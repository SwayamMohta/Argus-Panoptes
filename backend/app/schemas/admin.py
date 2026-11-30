from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import Field, field_validator, model_validator

from app.schemas.base import APIModel
from app.schemas.issues import IssueOut

NOTICE_CATEGORIES = ("water", "roads", "power", "weather", "infrastructure")


class IssueStatusUpdate(APIModel):
    status: Literal["reported", "under_review", "in_progress", "resolved"]
    description: str | None = Field(None, max_length=500)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("description must not be blank")
        return value


class ResolutionImageIn(APIModel):
    path: str = Field(min_length=1, max_length=500)


class AdminReportOut(IssueOut):
    author_id: UUID
    author_handle: str
    hidden_at: datetime | None
    hidden_reason: str | None


class AdminReportPage(APIModel):
    items: list[AdminReportOut]
    total: int
    page: int
    limit: int


class IssueModerationIn(APIModel):
    hidden: bool
    reason: str | None = Field(None, max_length=255)

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("reason must not be blank")
        return value


class CommentModerationIn(APIModel):
    hidden: bool


class CommentModerationOut(APIModel):
    id: UUID
    issue_id: UUID
    hidden: bool


class RoleUpdate(APIModel):
    role: Literal["citizen", "official", "admin"]


class AdminUserOut(APIModel):
    id: UUID
    handle: str
    display_name: str
    role: str


class AdminUserListItem(APIModel):
    id: UUID
    handle: str
    display_name: str
    email: str | None = None
    phone: str | None = None
    role: str
    score_percentage: Decimal
    digilocker_verified: bool
    created_at: datetime
    deleted_at: datetime | None = None


class AdminUserListPage(APIModel):
    items: list[AdminUserListItem]
    total: int
    page: int
    limit: int


class AdminUserDossier(AdminUserListItem):
    address: str | None = None
    area: str | None = None
    city: str | None = None
    state: str | None = None
    pincode: str | None = None
    reports_count: int = 0
    comments_count: int = 0


class UserSuspendIn(APIModel):
    suspended: bool


class SlaEscalationOut(APIModel):
    id: UUID
    user_id: UUID
    user_handle: str | None = None
    issue_id: UUID | None = None
    issue_public_ref: str | None = None
    issue_title: str | None = None
    area_id: UUID | None = None
    area_name: str | None = None
    service_standard_id: str
    service_standard_title: str | None = None
    note: str | None = None
    status: str
    created_at: datetime


class SlaEscalationPage(APIModel):
    items: list[SlaEscalationOut]
    total: int
    page: int
    limit: int


class SlaEscalationUpdateIn(APIModel):
    status: Literal["queued", "acknowledged", "closed"]


class WardDensityItem(APIModel):
    ward_id: UUID
    ward_name: str
    zone: str | None = None
    circle: str | None = None
    open_issue_count: int


class AdminStatsOut(APIModel):
    total_reports: int
    total_open: int
    urgent_count: int
    unassigned_count: int
    breakdown_by_status: dict[str, int]
    top_wards: list[WardDensityItem]
    total_users: int
    total_escalations: int
    queued_escalations: int = 0


class AuditLogOut(APIModel):
    id: int
    actor_id: UUID | None
    actor_handle: str | None = None
    action: str
    entity_type: str
    entity_id: str
    details: dict[str, Any]
    created_at: datetime


class AuditLogPage(APIModel):
    items: list[AuditLogOut]
    total: int
    page: int
    limit: int


class NoticeCreate(APIModel):
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,99}$")
    title: str = Field(min_length=1, max_length=200)
    summary: str = Field(min_length=1, max_length=5000)
    category: Literal["water", "roads", "power", "weather", "infrastructure"]
    category_label: str | None = Field(None, max_length=100)
    source: str = Field(min_length=1, max_length=150)
    published_on: date
    expires_on: date | None = None
    is_official: bool = True
    impact: str | None = None
    contact_helpline: str | None = Field(None, max_length=50)
    locality: str | None = Field(None, max_length=200)

    @model_validator(mode="after")
    def validate_expiry(self) -> "NoticeCreate":
        if self.expires_on is not None and self.expires_on < self.published_on:
            raise ValueError("expiresOn must not be before publishedOn")
        return self


class NoticeUpdate(APIModel):
    title: str | None = Field(None, min_length=1, max_length=200)
    summary: str | None = Field(None, min_length=1, max_length=5000)
    category: Literal["water", "roads", "power", "weather", "infrastructure"] | None = None
    category_label: str | None = Field(None, max_length=100)
    source: str | None = Field(None, min_length=1, max_length=150)
    published_on: date | None = None
    expires_on: date | None = None
    is_official: bool | None = None
    impact: str | None = None
    contact_helpline: str | None = Field(None, max_length=50)
    locality: str | None = Field(None, max_length=200)
