"""Apply an explicit SNS teaching proposal through the native atomic plan writer."""
from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.json_schema import SkipJsonSchema


class SnsDemoRoute(BaseModel):
    model_config = ConfigDict(extra="forbid")
    vehicle_id: int = Field(strict=True, gt=0)
    vehicle_num: str = Field(min_length=1, max_length=100)
    stops: list[str] = Field(min_length=1, max_length=200)
    departure_min: int = Field(strict=True, ge=0, lt=1440, description="Время отправления в минутах от начала даты")


class EditedPlanApply(BaseModel):
    model_config = ConfigDict(extra="forbid")
    operation_id: str = Field(min_length=8, max_length=100, pattern=r"^[A-Za-z0-9_.:-]+$")
    shipment_date: date
    routes: list[SnsDemoRoute] = Field(min_length=1, max_length=100)
    dock: str | None = Field(default=None, max_length=100)
    # Accept old pending intents so their exact replay remains possible.
    coarse_estimate_confirmed: SkipJsonSchema[bool] = Field(default=False, strict=True, exclude=True)

    @model_validator(mode="after")
    def validate_members(self) -> "SnsDemoApply":
        members = [st for route in self.routes for st in route.stops]
        vehicles = [route.vehicle_id for route in self.routes]
        if len(members) > 2000 or len(set(members)) != len(members):
            raise ValueError("Order numbers must be distinct and limited to 2000")
        if any(not st or len(st) > 100 or st != st.strip() for st in members):
            raise ValueError("Invalid order number")
        if len(set(vehicles)) != len(vehicles):
            raise ValueError("Each route requires a distinct vehicle")
        return self


class SnsDemoApply(EditedPlanApply):
    calculation_basis: Literal["STRAIGHT_LINE_TRAINING"] = "STRAIGHT_LINE_TRAINING"

    @model_validator(mode="after")
    def sns_only(self) -> "SnsDemoApply":
        if any(not st.startswith("SNSD-") for route in self.routes for st in route.stops):
            raise ValueError("Only SNS demo orders are allowed")
        return self


class ExistingEditedPlanApply(EditedPlanApply):
    source_plan_id: int = Field(strict=True, gt=0)
