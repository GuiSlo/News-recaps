"""Schemi Pydantic per validare le edizioni quotidiane e domenicali."""

from __future__ import annotations

from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator


class GeoLocation(BaseModel):
    """Posizione geografica per il pin sul globo 3D MapLibre."""

    name: str = Field(min_length=1)
    country: str = Field(min_length=1)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)


class NewsSource(BaseModel):
    """Singola fonte giornalistica verificata."""

    index: int = Field(ge=1)
    name: str = Field(min_length=1)
    title: str = Field(min_length=1)
    url: str = Field(min_length=8)
    language: str = Field(default="it", min_length=2, max_length=5)

    @field_validator("url")
    @classmethod
    def validate_http_url(cls, value: str) -> str:
        parsed = urlparse(value.strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError(f"URL non valido: {value}")
        return value.strip()


class AcronymItem(BaseModel):
    term: str = Field(min_length=1)
    meaning: str = Field(min_length=1)


class DailyKeyFigure(BaseModel):
    name: str = Field(min_length=1)
    role: str = Field(min_length=1)
    brief_bio: str = Field(min_length=1)


class DailyContextBox(BaseModel):
    place_context: str = Field(min_length=1)
    key_figures: list[DailyKeyFigure] = Field(default_factory=list)
    politics_and_bias: str = Field(min_length=1)
    acronyms: list[AcronymItem] = Field(default_factory=list)
    background: str = Field(min_length=1)


class DailyEvent(BaseModel):
    id: str = Field(min_length=2)
    category: Literal["italia", "esteri", "sotto_riportata"]
    title: str = Field(min_length=5, max_length=130)
    summary: str = Field(min_length=20)
    published_window: str = Field(min_length=3)
    location: GeoLocation
    context_box: DailyContextBox
    sources: list[NewsSource] = Field(min_length=2)

    @field_validator("sources")
    @classmethod
    def validate_distinct_sources(cls, sources: list[NewsSource]) -> list[NewsSource]:
        unique_names = {s.name.strip().lower() for s in sources}
        unique_hosts = {urlparse(s.url).netloc.lower().removeprefix("www.") for s in sources}
        if len(unique_names) < 2 and len(unique_hosts) < 2:
            raise ValueError("Ogni evento deve avere almeno 2 fonti diverse e distinte.")
        return sources


class DailyBriefing(BaseModel):
    """Schema completo di un'edizione quotidiana."""

    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    confirmed_date_banner: str = Field(min_length=10)
    edition_summary: str = Field(min_length=10)
    generated_at: str | None = None
    model: str | None = None
    events: list[DailyEvent] = Field(min_length=4, max_length=8)


class WeeklyKeyFigure(BaseModel):
    name: str = Field(min_length=1)
    role: str = Field(min_length=1)
    profile: str = Field(min_length=10)


class WeeklyContextBox(BaseModel):
    historical_background: str = Field(min_length=20)
    political_alignments: str = Field(min_length=20)
    key_figures: list[WeeklyKeyFigure] = Field(min_length=1)
    acronyms: list[AcronymItem] = Field(default_factory=list)


class WeeklyDossier(BaseModel):
    id: str = Field(min_length=2)
    region: str = Field(min_length=2)
    title: str = Field(min_length=5, max_length=140)
    executive_summary: str = Field(min_length=30)
    location: GeoLocation
    context_box: WeeklyContextBox
    sources: list[NewsSource] = Field(min_length=2)

    @field_validator("sources")
    @classmethod
    def validate_distinct_sources(cls, sources: list[NewsSource]) -> list[NewsSource]:
        unique_names = {s.name.strip().lower() for s in sources}
        if len(unique_names) < 2:
            raise ValueError("Ogni dossier deve citare almeno 2 fonti distinte.")
        return sources


class SourceBreakdownItem(BaseModel):
    name: str = Field(min_length=1)
    type: str = Field(min_length=1)
    reliability_note: str = Field(min_length=3)


class SourcesAudit(BaseModel):
    summary: str = Field(min_length=20)
    score: int = Field(ge=1, le=10)
    score_rationale: str = Field(min_length=20)
    source_breakdown: list[SourceBreakdownItem] = Field(min_length=2)


class WeeklyBriefing(BaseModel):
    """Schema completo dell'edizione domenicale."""

    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    week_start: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    confirmed_period_banner: str = Field(min_length=10)
    edition_summary: str = Field(min_length=10)
    generated_at: str | None = None
    model: str | None = None
    dossiers: list[WeeklyDossier] = Field(min_length=3, max_length=6)
    sources_audit: SourcesAudit
