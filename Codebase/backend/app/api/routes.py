import hashlib
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Header, HTTPException, UploadFile, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    AuthUser,
    create_access_token,
    get_current_user,
    hash_password,
    verify_google_id_token,
    verify_password,
)
from app.core.config import settings
from app.core.database import get_db
from app.models.entities import AnalystNote, Answer, ChatSession, ClaimAnalysis, Document, DocumentChunk, FinancialFact, User, Workspace
from app.schemas import (
    AnalystNoteResponse,
    AskRequest,
    AskResponse,
    AuthTokenResponse,
    AuthUserPayload,
    BalanceSheetResponse,
    CalculateRequest,
    CalculateResponse,
    ChatSessionCreateRequest,
    ChatSessionDetailResponse,
    ChatSessionResponse,
    ChatSessionUpdateRequest,
    ClaimAnalyseRequest,
    ClaimAnalysisResponse,
    ClaimResumeRequest,
    DocumentResponse,
    FinancialFactResponse,
    GoogleLoginRequest,
    LoginRequest,
    NoteCreateRequest,
    NoteUpdateRequest,
    PasswordChangeRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    WorkspaceCreateRequest,
    WorkspaceResponse,
    WorkspaceUpdateRequest,
)
from app.services.balance_sheet import get_document_balance_sheet
from app.services.calculator import calculate_ratios_from_db
from app.services.claim_checker import resume_claim_analysis, start_claim_analysis
from app.services.ingestion import run_document_ingestion
from app.services.notes_service import create_analyst_note
from app.services.qa_service import answer_question
from app.services.validation import validate_upload

router = APIRouter()


async def get_active_workspace_id(
    x_workspace_id: str | None = Header(default=None, alias="X-Workspace-Id"),
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UUID:
    if x_workspace_id:
        try:
            ws_uuid = UUID(x_workspace_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid X-Workspace-Id header") from exc
        ws = (
            await db.execute(
                select(Workspace).where(
                    Workspace.id == ws_uuid,
                    Workspace.owner_id == current_user.sub,
                )
            )
        ).scalar_one_or_none()
        if not ws:
            raise HTTPException(status_code=404, detail="Workspace not found")
        return ws.id

    default_ws = (
        await db.execute(
            select(Workspace)
            .where(Workspace.owner_id == current_user.sub)
            .order_by(Workspace.is_default.desc(), Workspace.created_at.asc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if default_ws is None:
        default_ws = Workspace(
            owner_id=current_user.sub,
            name="Default Workspace",
            is_default=True,
        )
        db.add(default_ws)
        await db.commit()
        await db.refresh(default_ws)
    return default_ws.id


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": settings.APP_NAME}


@router.get("/auth/me", response_model=AuthUserPayload)
async def auth_me(
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if current_user.auth_enabled:
        try:
            uid = UUID(current_user.sub)
            user = (await db.execute(select(User).where(User.id == uid))).scalar_one_or_none()
            if user:
                return AuthUserPayload(
                    sub=str(user.id),
                    email=user.email,
                    name=user.name,
                    picture=user.picture,
                    auth_provider=user.auth_provider,
                    has_password=bool(user.password_hash),
                    auth_enabled=True,
                )
        except ValueError:
            pass
    return AuthUserPayload(
        sub=current_user.sub,
        email=current_user.email,
        name=current_user.name,
        picture=current_user.picture,
        auth_provider="local",
        has_password=False,
        auth_enabled=current_user.auth_enabled,
    )


async def _ensure_default_workspace(db: AsyncSession, owner_id: str) -> None:
    existing = (
        await db.execute(select(Workspace.id).where(Workspace.owner_id == owner_id).limit(1))
    ).scalar_one_or_none()
    if existing is None:
        db.add(Workspace(owner_id=owner_id, name="Default Workspace", is_default=True))
        await db.commit()


def _build_token_response(user: User) -> AuthTokenResponse:
    sub = str(user.id)
    token = create_access_token(
        sub=sub,
        email=user.email,
        name=user.name,
        picture=user.picture,
    )
    return AuthTokenResponse(
        access_token=token,
        user=AuthUserPayload(
            sub=sub,
            email=user.email,
            name=user.name,
            picture=user.picture,
            auth_provider=user.auth_provider,
            has_password=bool(user.password_hash),
            auth_enabled=True,
        ),
    )


@router.patch("/auth/profile", response_model=AuthTokenResponse)
async def update_profile(
    req: ProfileUpdateRequest,
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        uid = UUID(current_user.sub)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Profile updates require a signed-in user.") from exc

    user = (await db.execute(select(User).where(User.id == uid))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.name = req.name.strip()
    await db.commit()
    await db.refresh(user)
    return _build_token_response(user)


@router.post("/auth/password")
async def change_password(
    req: PasswordChangeRequest,
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        uid = UUID(current_user.sub)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Password updates require a signed-in user.") from exc

    user = (await db.execute(select(User).where(User.id == uid))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.password_hash:
        if not req.current_password or not verify_password(req.current_password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )

    user.password_hash = hash_password(req.new_password)
    await db.commit()
    return {"status": "updated"}


@router.post("/auth/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
async def register_user(req: RegisterRequest, db: AsyncSession = Depends(get_db)):
    email = req.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")

    existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists. Please sign in.")

    user = User(
        email=email,
        name=req.name.strip(),
        password_hash=hash_password(req.password),
        auth_provider="email",
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    await _ensure_default_workspace(db, str(user.id))
    return _build_token_response(user)


@router.post("/auth/login", response_model=AuthTokenResponse)
async def login_user(req: LoginRequest, db: AsyncSession = Depends(get_db)):
    email = req.email.strip().lower()
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    await _ensure_default_workspace(db, str(user.id))
    return _build_token_response(user)


@router.post("/auth/google", response_model=AuthTokenResponse)
async def google_login(req: GoogleLoginRequest, db: AsyncSession = Depends(get_db)):
    claims = verify_google_id_token(req.credential)
    google_sub = str(claims["sub"])
    email = str(claims["email"]).strip().lower()
    name = str(claims.get("name") or email.split("@")[0])
    picture = claims.get("picture")

    user = (
        await db.execute(
            select(User).where((User.google_sub == google_sub) | (User.email == email))
        )
    ).scalar_one_or_none()

    if user is None:
        user = User(
            email=email,
            name=name,
            picture=picture,
            auth_provider="google",
            google_sub=google_sub,
        )
        db.add(user)
    else:
        user.google_sub = user.google_sub or google_sub
        if picture:
            user.picture = picture
        if not user.name:
            user.name = name

    await db.commit()
    await db.refresh(user)
    await _ensure_default_workspace(db, str(user.id))
    return _build_token_response(user)


@router.get("/workspaces", response_model=list[WorkspaceResponse])
async def list_workspaces(
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(Workspace)
            .where(Workspace.owner_id == current_user.sub)
            .order_by(Workspace.is_default.desc(), Workspace.created_at.asc())
        )
    ).scalars().all()
    if not rows:
        default_ws = Workspace(
            owner_id=current_user.sub,
            name="Default Workspace",
            is_default=True,
        )
        db.add(default_ws)
        await db.commit()
        await db.refresh(default_ws)
        return [default_ws]
    return list(rows)


@router.post("/workspaces", response_model=WorkspaceResponse, status_code=status.HTTP_201_CREATED)
async def create_workspace(
    req: WorkspaceCreateRequest,
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = Workspace(owner_id=current_user.sub, name=req.name.strip(), is_default=False)
    db.add(ws)
    await db.commit()
    await db.refresh(ws)
    return ws


@router.patch("/workspaces/{workspace_id}", response_model=WorkspaceResponse)
async def update_workspace(
    workspace_id: UUID,
    req: WorkspaceUpdateRequest,
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = (
        await db.execute(
            select(Workspace).where(
                Workspace.id == workspace_id,
                Workspace.owner_id == current_user.sub,
            )
        )
    ).scalar_one_or_none()
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")
    ws.name = req.name.strip()
    await db.commit()
    await db.refresh(ws)
    return ws


@router.delete("/workspaces/{workspace_id}")
async def delete_workspace(
    workspace_id: UUID,
    current_user: AuthUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    all_ws = (
        await db.execute(select(Workspace).where(Workspace.owner_id == current_user.sub))
    ).scalars().all()
    target = next((w for w in all_ws if w.id == workspace_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Workspace not found")
    if len(all_ws) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete the only remaining workspace.",
        )

    docs = (
        await db.execute(select(Document).where(Document.workspace_id == workspace_id))
    ).scalars().all()
    for doc in docs:
        fp = Path(doc.file_path)
        if fp.exists():
            fp.unlink(missing_ok=True)

    await db.delete(target)
    await db.commit()
    return {"deleted": True, "id": str(workspace_id)}


@router.post("/documents", response_model=DocumentResponse, status_code=status.HTTP_202_ACCEPTED)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    is_public_filing: bool = Form(True),
    company: str | None = Form(None),
    fiscal_year: str | None = Form(None),
    basis: str = Form("consolidated"),
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    content = await file.read()
    file_type = validate_upload(file.filename or "", content)
    file_hash = hashlib.sha256(content).hexdigest()

    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    doc_id = uuid4()
    safe_name = Path(file.filename or "upload").name
    dest_path = settings.UPLOAD_DIR / f"{doc_id}_{safe_name}"
    dest_path.write_bytes(content)

    doc = Document(
        id=doc_id,
        workspace_id=workspace_id,
        filename=safe_name,
        file_type=file_type,
        file_path=str(dest_path),
        file_size_bytes=len(content),
        file_hash=file_hash,
        is_public_filing=is_public_filing,
        status="queued",
        progress_pct=5,
        progress_message="File validated and queued for ingestion.",
        company=company,
        fiscal_year=fiscal_year,
        basis=basis if basis in {"consolidated", "standalone"} else "consolidated",
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    background_tasks.add_task(run_document_ingestion, doc.id)
    return doc


@router.post("/documents/{document_id}/reprocess", response_model=DocumentResponse, status_code=status.HTTP_202_ACCEPTED)
async def reprocess_document(
    document_id: UUID,
    background_tasks: BackgroundTasks,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not Path(doc.file_path).exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uploaded source file no longer exists on disk. Please re-upload.",
        )

    await db.execute(delete(FinancialFact).where(FinancialFact.document_id == doc.id))
    await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))
    doc.status = "queued"
    doc.parser_version = None
    doc.error_message = None
    doc.skipped_chunks = []
    doc.progress_pct = 5
    doc.progress_message = "Queued for full re-processing with updated parser..."
    await db.commit()
    await db.refresh(doc)

    background_tasks.add_task(run_document_ingestion, doc.id)
    return doc


@router.get("/documents", response_model=list[DocumentResponse])
async def list_documents(
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(Document)
            .where(Document.workspace_id == workspace_id)
            .order_by(Document.created_at.desc())
        )
    ).scalars().all()
    return list(rows)


@router.get("/documents/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@router.post("/documents/{document_id}/retry", response_model=DocumentResponse, status_code=status.HTTP_202_ACCEPTED)
async def retry_document(
    document_id: UUID,
    background_tasks: BackgroundTasks,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.status not in {"failed", "queued"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Document is currently '{doc.status}' and cannot be retried.",
        )
    if not Path(doc.file_path).exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uploaded source file no longer exists on disk. Please re-upload.",
        )

    doc.status = "queued"
    doc.error_message = None
    doc.progress_message = "Retrying from last completed stage..."
    await db.commit()
    await db.refresh(doc)

    background_tasks.add_task(run_document_ingestion, doc.id)
    return doc


@router.post("/documents/{document_id}/reprocess", response_model=DocumentResponse, status_code=status.HTTP_202_ACCEPTED)
async def reprocess_document(
    document_id: UUID,
    background_tasks: BackgroundTasks,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not Path(doc.file_path).exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uploaded source file no longer exists on disk. Please re-upload.",
        )

    await db.execute(delete(FinancialFact).where(FinancialFact.document_id == doc.id))
    await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))
    doc.status = "queued"
    doc.parser_version = None
    doc.error_message = None
    doc.skipped_chunks = []
    doc.progress_pct = 5
    doc.progress_message = "Queued for full re-processing with updated parser..."
    await db.commit()
    await db.refresh(doc)

    background_tasks.add_task(run_document_ingestion, doc.id)
    return doc


@router.get("/documents/{document_id}/facts", response_model=list[FinancialFactResponse])
async def get_document_facts(
    document_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(Document.id).where(Document.id == document_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    rows = (
        await db.execute(select(FinancialFact).where(FinancialFact.document_id == document_id))
    ).scalars().all()
    return list(rows)


@router.get("/documents/{document_id}/balance-sheet", response_model=BalanceSheetResponse)
async def get_balance_sheet(
    document_id: UUID,
    basis: str | None = None,
    fiscal_year: str | None = None,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    res = await get_document_balance_sheet(
        db,
        document_id=document_id,
        workspace_id=workspace_id,
        basis=basis,
        fiscal_year=fiscal_year,
    )
    if res is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return res


async def _erase_upload(upload_id: UUID, workspace_id: UUID, db: AsyncSession) -> dict[str, str]:
    doc = (
        await db.execute(
            select(Document).where(Document.id == upload_id, Document.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Upload not found")

    file_path = Path(doc.file_path)
    if file_path.exists():
        file_path.unlink(missing_ok=True)

    # Erase Answer audit traces referencing this document ID
    all_answers = (
        await db.execute(select(Answer).where(Answer.workspace_id == workspace_id))
    ).scalars().all()
    uid_str = str(upload_id)
    for ans in all_answers:
        if uid_str in (ans.document_ids or []):
            await db.execute(delete(Answer).where(Answer.id == ans.id))

    await db.delete(doc)
    await db.commit()
    return {"status": "deleted", "id": uid_str}


@router.delete("/uploads/{upload_id}")
async def delete_upload(
    upload_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    return await _erase_upload(upload_id, workspace_id, db)


@router.delete("/documents/{upload_id}")
async def delete_document_alias(
    upload_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    return await _erase_upload(upload_id, workspace_id, db)


@router.post("/chats", response_model=ChatSessionResponse, status_code=status.HTTP_201_CREATED)
async def create_chat_session(
    req: ChatSessionCreateRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    docs = list(
        (
            await db.execute(
                select(Document).where(
                    Document.id.in_(req.document_ids),
                    Document.workspace_id == workspace_id,
                )
            )
        ).scalars().all()
    )
    if len(docs) != len(set(req.document_ids)):
        raise HTTPException(status_code=404, detail="One or more selected documents were not found in this workspace.")

    session = ChatSession(
        workspace_id=workspace_id,
        title="New Financial Chat",
        document_ids=[str(d) for d in req.document_ids],
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return session


@router.get("/chats", response_model=list[ChatSessionResponse])
async def list_chat_sessions(
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(ChatSession)
            .where(ChatSession.workspace_id == workspace_id)
            .order_by(ChatSession.is_pinned.desc(), ChatSession.updated_at.desc())
        )
    ).scalars().all()
    return list(rows)


@router.patch("/chats/{chat_id}", response_model=ChatSessionResponse)
async def update_chat_session(
    chat_id: UUID,
    req: ChatSessionUpdateRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    session = (
        await db.execute(
            select(ChatSession).where(ChatSession.id == chat_id, ChatSession.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found")
    if req.title is not None:
        session.title = req.title.strip()
    if req.is_pinned is not None:
        session.is_pinned = req.is_pinned
    await db.commit()
    await db.refresh(session)
    return session


@router.get("/chats/{chat_id}", response_model=ChatSessionDetailResponse)
async def get_chat_session(
    chat_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy.orm import selectinload

    session = (
        await db.execute(
            select(ChatSession)
            .where(ChatSession.id == chat_id, ChatSession.workspace_id == workspace_id)
            .options(selectinload(ChatSession.messages))
        )
    ).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found")
    return session


@router.delete("/chats/{chat_id}")
async def delete_chat_session(
    chat_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    session = (
        await db.execute(
            select(ChatSession).where(ChatSession.id == chat_id, ChatSession.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found")
    await db.delete(session)
    await db.commit()
    return {"status": "deleted", "id": str(chat_id)}


@router.post("/ask", response_model=AskResponse)
async def ask_chatbot(
    req: AskRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    if req.document_ids:
        ws_docs = (
            await db.execute(
                select(Document.id).where(
                    Document.id.in_(req.document_ids),
                    Document.workspace_id == workspace_id,
                )
            )
        ).scalars().all()
        if len(ws_docs) != len(set(req.document_ids)):
            raise HTTPException(status_code=404, detail="One or more selected documents were not found in this workspace.")
    try:
        return await answer_question(
            db,
            query=req.query,
            document_ids=req.document_ids,
            chat_id=req.chat_id,
            company=req.company,
            fiscal_year=req.fiscal_year,
            workspace_id=workspace_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/claims/analyse", response_model=ClaimAnalysisResponse)
async def analyse_claims(
    req: ClaimAnalyseRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    if req.document_id is None and not (req.claim_text or "").strip():
        raise HTTPException(
            status_code=422,
            detail="Provide either a source document_id or pasted claim_text.",
        )
    if req.document_id is not None:
        doc = (
            await db.execute(
                select(Document).where(Document.id == req.document_id, Document.workspace_id == workspace_id)
            )
        ).scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found")
    if req.reference_document_ids:
        ref_docs = (
            await db.execute(
                select(Document.id).where(
                    Document.id.in_(req.reference_document_ids),
                    Document.workspace_id == workspace_id,
                )
            )
        ).scalars().all()
        if len(ref_docs) != len(set(req.reference_document_ids)):
            raise HTTPException(status_code=404, detail="One or more reference documents were not found in this workspace.")
    return await start_claim_analysis(
        db,
        document_id=req.document_id,
        claim_text=req.claim_text,
        reference_document_ids=req.reference_document_ids,
        workspace_id=workspace_id,
    )


@router.post("/claims/{analysis_id}/resume", response_model=ClaimAnalysisResponse)
async def resume_claims(
    analysis_id: UUID,
    req: ClaimResumeRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(
            select(ClaimAnalysis.id).where(
                ClaimAnalysis.id == analysis_id,
                ClaimAnalysis.workspace_id == workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Claim analysis not found")
    try:
        return await resume_claim_analysis(db, analysis_id=analysis_id, req=req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/claims", response_model=list[ClaimAnalysisResponse])
async def list_claim_analyses(
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(ClaimAnalysis)
            .where(ClaimAnalysis.workspace_id == workspace_id)
            .order_by(ClaimAnalysis.created_at.desc())
        )
    ).scalars().all()
    return list(rows)


@router.get("/claims/{analysis_id}", response_model=ClaimAnalysisResponse)
async def get_claim_analysis(
    analysis_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(
            select(ClaimAnalysis).where(
                ClaimAnalysis.id == analysis_id,
                ClaimAnalysis.workspace_id == workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Claim analysis not found")
    return row


@router.post("/calculate", response_model=CalculateResponse)
async def calculate_ratios(
    req: CalculateRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    if req.document_id is not None:
        doc = (
            await db.execute(
                select(Document.id).where(Document.id == req.document_id, Document.workspace_id == workspace_id)
            )
        ).scalar_one_or_none()
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found in this workspace")
    return await calculate_ratios_from_db(db, req)


@router.post("/notes", response_model=AnalystNoteResponse)
async def generate_note(
    req: NoteCreateRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    analysis = (
        await db.execute(
            select(ClaimAnalysis.id).where(
                ClaimAnalysis.id == req.claim_analysis_id,
                ClaimAnalysis.workspace_id == workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not analysis:
        raise HTTPException(status_code=404, detail="Claim analysis not found in this workspace")
    try:
        return await create_analyst_note(
            db,
            claim_analysis_id=req.claim_analysis_id,
            title=req.title,
            workspace_id=workspace_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/notes", response_model=list[AnalystNoteResponse])
async def list_notes(
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(AnalystNote)
            .where(AnalystNote.workspace_id == workspace_id)
            .order_by(AnalystNote.created_at.desc())
        )
    ).scalars().all()
    return list(rows)


@router.get("/notes/{note_id}", response_model=AnalystNoteResponse)
async def get_note(
    note_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    note = (
        await db.execute(
            select(AnalystNote).where(AnalystNote.id == note_id, AnalystNote.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    return note


@router.put("/notes/{note_id}", response_model=AnalystNoteResponse)
async def update_note(
    note_id: UUID,
    req: NoteUpdateRequest,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    note = (
        await db.execute(
            select(AnalystNote).where(AnalystNote.id == note_id, AnalystNote.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    if req.title is not None:
        note.title = req.title
    note.content_markdown = req.content_markdown
    await db.commit()
    await db.refresh(note)
    return note


@router.delete("/notes/{note_id}")
async def delete_note(
    note_id: UUID,
    workspace_id: UUID = Depends(get_active_workspace_id),
    db: AsyncSession = Depends(get_db),
):
    note = (
        await db.execute(
            select(AnalystNote).where(AnalystNote.id == note_id, AnalystNote.workspace_id == workspace_id)
        )
    ).scalar_one_or_none()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    await db.delete(note)
    await db.commit()
    return {"deleted": True, "id": str(note_id)}
