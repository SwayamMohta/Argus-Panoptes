from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import AdminUser, DbSession
from app.models.admin import AdminAuditLog
from app.models.civic import SlaEscalation
from app.models.issue import Comment, Issue
from app.models.reference import Area, Notice, ServiceStandard
from app.models.user import Profile
from app.schemas.admin import (
    AdminReportOut,
    AdminReportPage,
    AdminStatsOut,
    AdminUserDossier,
    AdminUserListItem,
    AdminUserListPage,
    AdminUserOut,
    AuditLogOut,
    AuditLogPage,
    CommentModerationIn,
    CommentModerationOut,
    IssueModerationIn,
    NoticeCreate,
    NoticeUpdate,
    RoleUpdate,
    SlaEscalationOut,
    SlaEscalationPage,
    SlaEscalationUpdateIn,
    UserSuspendIn,
    WardDensityItem,
)
from app.schemas.reference import NoticeOut
from app.services.admin import log_audit
from app.services.issues import to_issue_out

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/reports", response_model=AdminReportPage)
def moderation_queue(
    admin: AdminUser,
    db: DbSession,
    status: str | None = None,
    category_id: str | None = Query(None, alias="categoryId"),
    area_id: UUID | None = Query(None, alias="areaId"),
    q: str | None = None,
    urgent: bool | None = None,
    assignment_status: str | None = Query(None, alias="assignmentStatus"),
    open_only: bool | None = Query(None, alias="openOnly"),
    hidden: bool | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    filters = []
    if status:
        filters.append(Issue.status == status)
    elif open_only:
        filters.append(Issue.status != "resolved")
    if category_id:
        filters.append(Issue.category_id == category_id)
    if area_id:
        filters.append(Issue.area_id == area_id)
    if urgent is True:
        filters.append(
            (Issue.priority.in_(["urgent", "safety_hazard"])) | (Issue.is_urgent_hazard.is_(True))
        )
    if assignment_status == "unassigned":
        filters.append(Issue.area_assignment_status.in_(["unmatched", "ambiguous"]))
    elif assignment_status:
        filters.append(Issue.area_assignment_status == assignment_status)
    if hidden is not None:
        filters.append(Issue.hidden_at.is_not(None) if hidden else Issue.hidden_at.is_(None))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        author_subq = select(Profile.id).where(Profile.handle.ilike(pattern))
        filters.append(
            or_(
                Issue.public_ref.ilike(pattern),
                Issue.title.ilike(pattern),
                Issue.description.ilike(pattern),
                Issue.location_text.ilike(pattern),
                Issue.author_id.in_(author_subq),
            )
        )

    total = db.scalar(select(func.count()).select_from(select(Issue.id).where(*filters).subquery()))
    issues = list(
        db.scalars(
            select(Issue)
            .where(*filters)
            .order_by(Issue.created_at.desc(), Issue.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        ).all()
    )
    # Moderators can see anonymous authorship here, so the read is auditable.
    log_audit(
        db,
        admin,
        "moderation.view",
        "admin_reports",
        "list",
        {
            "count": len(issues),
            "status": status,
            "hidden": hidden,
            "categoryId": category_id,
            "areaId": str(area_id) if area_id else None,
        },
    )
    db.commit()
    return AdminReportPage(
        items=[_report_out(db, issue) for issue in issues],
        total=total or 0,
        page=page,
        limit=limit,
    )


@router.patch("/reports/{issue_id}", response_model=AdminReportOut)
def moderate_issue(
    issue_id: UUID,
    payload: IssueModerationIn,
    admin: AdminUser,
    db: DbSession,
):
    issue = db.get(Issue, issue_id)
    if issue is None:
        raise HTTPException(status_code=404, detail="Issue not found")

    if payload.hidden:
        issue.hidden_at = datetime.now(UTC)
        issue.hidden_reason = payload.reason
    else:
        issue.hidden_at = None
        issue.hidden_reason = None
    log_audit(
        db,
        admin,
        "issue.hide" if payload.hidden else "issue.unhide",
        "issue",
        issue.id,
        {"reason": payload.reason},
    )
    db.commit()
    return _report_out(db, issue)


@router.patch("/comments/{comment_id}", response_model=CommentModerationOut)
def moderate_comment(
    comment_id: UUID,
    payload: CommentModerationIn,
    admin: AdminUser,
    db: DbSession,
):
    comment = db.get(Comment, comment_id)
    if comment is None:
        raise HTTPException(status_code=404, detail="Comment not found")

    comment.deleted_at = datetime.now(UTC) if payload.hidden else None
    log_audit(
        db,
        admin,
        "comment.hide" if payload.hidden else "comment.unhide",
        "comment",
        comment.id,
    )
    db.commit()
    return CommentModerationOut(id=comment.id, issue_id=comment.issue_id, hidden=payload.hidden)


@router.get("/audit-log", response_model=AuditLogPage)
def audit_log(
    admin: AdminUser,
    db: DbSession,
    action_prefix: str | None = Query(None, alias="actionPrefix"),
    exclude_reads: bool = Query(False, alias="excludeReads"),
    q: str | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    filters = []
    if exclude_reads:
        filters.append(AdminAuditLog.action != "moderation.view")
    if action_prefix and action_prefix.strip():
        filters.append(AdminAuditLog.action.like(f"{action_prefix.strip()}%"))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        actor_subq = select(Profile.id).where(Profile.handle.ilike(pattern))
        filters.append(
            or_(
                AdminAuditLog.action.ilike(pattern),
                AdminAuditLog.entity_type.ilike(pattern),
                AdminAuditLog.entity_id.ilike(pattern),
                AdminAuditLog.actor_id.in_(actor_subq),
            )
        )

    total = db.scalar(
        select(func.count()).select_from(select(AdminAuditLog.id).where(*filters).subquery())
    )
    items = list(
        db.scalars(
            select(AdminAuditLog)
            .where(*filters)
            .order_by(AdminAuditLog.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        ).all()
    )
    actor_ids = {item.actor_id for item in items if item.actor_id}
    actors_by_id = (
        {p.id: p.handle for p in db.scalars(select(Profile).where(Profile.id.in_(actor_ids))).all()}
        if actor_ids
        else {}
    )
    out_items = [
        AuditLogOut(
            id=item.id,
            actor_id=item.actor_id,
            actor_handle=actors_by_id.get(item.actor_id) if item.actor_id else None,
            action=item.action,
            entity_type=item.entity_type,
            entity_id=item.entity_id,
            details=item.details,
            created_at=item.created_at,
        )
        for item in items
    ]
    return AuditLogPage(
        items=out_items,
        total=total or 0,
        page=page,
        limit=limit,
    )


@router.patch("/users/{user_id}/role", response_model=AdminUserOut)
def assign_role(user_id: UUID, payload: RoleUpdate, admin: AdminUser, db: DbSession):
    target = db.get(Profile, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == admin.id:
        raise HTTPException(status_code=422, detail="Admins cannot change their own role")

    previous = target.role
    target.role = payload.role
    log_audit(
        db,
        admin,
        "user.role",
        "profile",
        target.id,
        {"from": previous, "to": payload.role},
    )
    db.commit()
    return AdminUserOut.model_validate(target)


@router.get("/users", response_model=AdminUserListPage)
def list_users(
    admin: AdminUser,
    db: DbSession,
    q: str | None = None,
    role: str | None = None,
    deleted: bool | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    filters = []
    if q:
        search = f"%{q.strip()}%"
        filters.append(
            Profile.handle.ilike(search)
            | Profile.display_name.ilike(search)
            | Profile.email.ilike(search)
        )
    if role:
        filters.append(Profile.role == role)
    if deleted is not None:
        filters.append(Profile.deleted_at.is_not(None) if deleted else Profile.deleted_at.is_(None))

    total = db.scalar(
        select(func.count()).select_from(select(Profile.id).where(*filters).subquery())
    )
    users = list(
        db.scalars(
            select(Profile)
            .where(*filters)
            .order_by(Profile.created_at.desc(), Profile.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        ).all()
    )
    return AdminUserListPage(
        items=[AdminUserListItem.model_validate(u) for u in users],
        total=total or 0,
        page=page,
        limit=limit,
    )


@router.get("/users/{user_id}", response_model=AdminUserDossier)
def get_user_dossier(
    user_id: UUID,
    admin: AdminUser,
    db: DbSession,
):
    user = db.get(Profile, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")

    reports_count = db.scalar(select(func.count(Issue.id)).where(Issue.author_id == user_id)) or 0
    comments_count = (
        db.scalar(select(func.count(Comment.id)).where(Comment.author_id == user_id)) or 0
    )

    return AdminUserDossier(
        **AdminUserListItem.model_validate(user).model_dump(),
        address=user.address,
        area=user.area,
        city=user.city,
        state=user.state,
        pincode=user.pincode,
        reports_count=reports_count,
        comments_count=comments_count,
    )


@router.patch("/users/{user_id}/suspend", response_model=AdminUserOut)
def suspend_user(
    user_id: UUID,
    payload: UserSuspendIn,
    admin: AdminUser,
    db: DbSession,
):
    target = db.get(Profile, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == admin.id:
        raise HTTPException(status_code=422, detail="Admins cannot suspend themselves")

    target.deleted_at = datetime.now(UTC) if payload.suspended else None
    log_audit(
        db,
        admin,
        "user.suspend" if payload.suspended else "user.unsuspend",
        "profile",
        target.id,
        {"suspended": payload.suspended},
    )
    db.commit()
    return AdminUserOut.model_validate(target)


def _escalation_out(db, esc: SlaEscalation) -> SlaEscalationOut:
    user = db.get(Profile, esc.user_id)
    issue = db.get(Issue, esc.issue_id) if esc.issue_id else None
    area = db.get(Area, issue.area_id) if issue and issue.area_id else None
    standard = db.get(ServiceStandard, esc.service_standard_id)
    return SlaEscalationOut(
        id=esc.id,
        user_id=esc.user_id,
        user_handle=user.handle if user else None,
        issue_id=esc.issue_id,
        issue_public_ref=issue.public_ref if issue else None,
        issue_title=issue.title if issue else None,
        area_id=area.id if area else None,
        area_name=area.name if area else None,
        service_standard_id=esc.service_standard_id,
        service_standard_title=standard.service if standard else esc.service_standard_id,
        note=esc.note,
        status=esc.status,
        created_at=esc.created_at,
    )


@router.get("/sla-escalations", response_model=SlaEscalationPage)
def list_sla_escalations(
    admin: AdminUser,
    db: DbSession,
    status: str | None = None,
    area_id: UUID | None = Query(None, alias="areaId"),
    issue_id: UUID | None = Query(None, alias="issueId"),
    q: str | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    filters = []
    if status:
        filters.append(SlaEscalation.status == status)
    if issue_id:
        filters.append(SlaEscalation.issue_id == issue_id)
    if area_id:
        filters.append(SlaEscalation.issue_id.in_(select(Issue.id).where(Issue.area_id == area_id)))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        issue_subq = select(Issue.id).where(
            or_(Issue.public_ref.ilike(pattern), Issue.title.ilike(pattern))
        )
        std_subq = select(ServiceStandard.id).where(ServiceStandard.service.ilike(pattern))
        filters.append(
            or_(
                SlaEscalation.note.ilike(pattern),
                SlaEscalation.service_standard_id.ilike(pattern),
                SlaEscalation.service_standard_id.in_(std_subq),
                SlaEscalation.issue_id.in_(issue_subq),
            )
        )

    total = db.scalar(
        select(func.count()).select_from(select(SlaEscalation.id).where(*filters).subquery())
    )
    escalations = list(
        db.scalars(
            select(SlaEscalation)
            .where(*filters)
            .order_by(SlaEscalation.created_at.desc(), SlaEscalation.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        ).all()
    )

    return SlaEscalationPage(
        items=[_escalation_out(db, esc) for esc in escalations],
        total=total or 0,
        page=page,
        limit=limit,
    )


@router.patch("/sla-escalations/{escalation_id}", response_model=SlaEscalationOut)
def update_sla_escalation(
    escalation_id: UUID,
    payload: SlaEscalationUpdateIn,
    admin: AdminUser,
    db: DbSession,
):
    esc = db.get(SlaEscalation, escalation_id)
    if esc is None:
        raise HTTPException(status_code=404, detail="SLA escalation not found")

    previous = esc.status
    esc.status = payload.status
    log_audit(
        db,
        admin,
        "sla.update",
        "sla_escalation",
        esc.id,
        {"from": previous, "to": payload.status},
    )
    db.commit()
    return _escalation_out(db, esc)


@router.get("/stats", response_model=AdminStatsOut)
def get_admin_stats(
    admin: AdminUser,
    db: DbSession,
    area_id: UUID | None = Query(None, alias="areaId"),
):
    issue_scope = [Issue.area_id == area_id] if area_id else []
    total_reports = db.scalar(select(func.count(Issue.id)).where(*issue_scope)) or 0
    total_open = (
        db.scalar(
            select(func.count(Issue.id)).where(
                *issue_scope, Issue.status != "resolved", Issue.hidden_at.is_(None)
            )
        )
        or 0
    )
    urgent_count = (
        db.scalar(
            select(func.count(Issue.id)).where(
                *issue_scope,
                Issue.status != "resolved",
                Issue.hidden_at.is_(None),
                (Issue.priority.in_(["urgent", "safety_hazard"]))
                | (Issue.is_urgent_hazard.is_(True)),
            )
        )
        or 0
    )
    unassigned_count = (
        db.scalar(
            select(func.count(Issue.id)).where(
                *issue_scope,
                Issue.status != "resolved",
                Issue.hidden_at.is_(None),
                Issue.area_assignment_status.in_(["unmatched", "ambiguous"]),
            )
        )
        or 0
    )

    status_counts_rows = db.execute(
        select(Issue.status, func.count(Issue.id)).where(*issue_scope).group_by(Issue.status)
    ).all()
    breakdown = {s: 0 for s in ("reported", "under_review", "in_progress", "resolved")}
    for s, c in status_counts_rows:
        if s in breakdown:
            breakdown[s] = c

    top_ward_rows = db.execute(
        select(
            Area.id,
            Area.name,
            Area.zone,
            Area.circle,
            func.count(Issue.id).label("issue_count"),
        )
        .join(Issue, Issue.area_id == Area.id)
        .where(Issue.status != "resolved", Issue.hidden_at.is_(None))
        .group_by(Area.id, Area.name, Area.zone, Area.circle)
        .order_by(func.count(Issue.id).desc())
        .limit(5)
    ).all()
    top_wards = [
        WardDensityItem(
            ward_id=row.id,
            ward_name=row.name,
            zone=row.zone,
            circle=row.circle,
            open_issue_count=row.issue_count,
        )
        for row in top_ward_rows
    ]

    total_users = db.scalar(select(func.count(Profile.id))) or 0
    esc_scope = (
        [SlaEscalation.issue_id.in_(select(Issue.id).where(Issue.area_id == area_id))]
        if area_id
        else []
    )
    total_escalations = db.scalar(select(func.count(SlaEscalation.id)).where(*esc_scope)) or 0
    queued_escalations = (
        db.scalar(
            select(func.count(SlaEscalation.id)).where(*esc_scope, SlaEscalation.status == "queued")
        )
        or 0
    )

    return AdminStatsOut(
        total_reports=total_reports,
        total_open=total_open,
        urgent_count=urgent_count,
        unassigned_count=unassigned_count,
        breakdown_by_status=breakdown,
        top_wards=top_wards,
        total_users=total_users,
        total_escalations=total_escalations,
        queued_escalations=queued_escalations,
    )


@router.post("/notices", response_model=NoticeOut, status_code=201)
def create_notice(payload: NoticeCreate, admin: AdminUser, db: DbSession):
    notice = Notice(
        id=payload.id,
        title=payload.title,
        summary=payload.summary,
        category=payload.category,
        category_label=payload.category_label or payload.category.title(),
        source=payload.source,
        published_on=payload.published_on,
        expires_on=payload.expires_on,
        is_official=payload.is_official,
        impact=payload.impact,
        contact_helpline=payload.contact_helpline,
        locality_text=payload.locality,
    )
    db.add(notice)
    log_audit(db, admin, "notice.create", "notice", notice.id)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Notice already exists") from None
    return notice


@router.patch("/notices/{notice_id}", response_model=NoticeOut)
def update_notice(notice_id: str, payload: NoticeUpdate, admin: AdminUser, db: DbSession):
    notice = db.get(Notice, notice_id)
    if notice is None:
        raise HTTPException(status_code=404, detail="Notice not found")

    data = payload.model_dump(exclude_unset=True)
    if "category" in data and "category_label" not in data:
        notice.category_label = data["category"].title()
    if "locality" in data:
        notice.locality_text = data.pop("locality")
    published = data.get("published_on", notice.published_on)
    expires = data.get("expires_on", notice.expires_on)
    if expires is not None and expires < published:
        raise HTTPException(status_code=422, detail="expiresOn must not be before publishedOn")

    for field, value in data.items():
        setattr(notice, field, value)
    log_audit(db, admin, "notice.update", "notice", notice.id, {"fields": sorted(data)})
    db.commit()
    return notice


@router.delete("/notices/{notice_id}", status_code=204)
def delete_notice(notice_id: str, admin: AdminUser, db: DbSession):
    notice = db.get(Notice, notice_id)
    if notice is None:
        raise HTTPException(status_code=404, detail="Notice not found")
    log_audit(db, admin, "notice.delete", "notice", notice.id)
    db.delete(notice)
    db.commit()
    return Response(status_code=204)


def _report_out(db, issue: Issue) -> AdminReportOut:
    area = db.get(Area, issue.area_id) if issue.area_id else None
    author = db.get(Profile, issue.author_id)
    base = to_issue_out(issue, area.name if area else None, author.handle if author else None)
    return AdminReportOut(
        **base.model_dump(),
        author_id=issue.author_id,
        author_handle=author.handle if author else "Unknown",
        hidden_at=issue.hidden_at,
        hidden_reason=issue.hidden_reason,
    )
