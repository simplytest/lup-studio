from typing import Optional, Dict, Any
from pydantic import BaseModel, ConfigDict


class UserSettingsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    theme: str
    settings_json: Dict[str, Any] = {}


class UserSettingsUpdateRequest(BaseModel):
    theme: Optional[str] = None
    settings_json: Optional[Dict[str, Any]] = None
