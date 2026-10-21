import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, Field

class UserRegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=6, description="Mindestens 6 Zeichen")
    name: str = Field(..., min_length=2)
    local_workspace_path: Optional[str] = Field(None, description="Optionaler eigener lokaler Pfad")

class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str

class UserCreateRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=6, description="Mindestens 6 Zeichen")
    name: str = Field(..., min_length=2)
    local_workspace_path: Optional[str] = None

class UserUpdateRequest(BaseModel):
    email: Optional[EmailStr] = None
    name: Optional[str] = None
    password: Optional[str] = None
    local_workspace_path: Optional[str] = None

class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    local_workspace_path: str
    created_at: datetime

    class Config:
        from_attributes = True

class UserDetailResponse(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    local_workspace_path: str
    created_at: datetime
    updated_at: Optional[datetime] = None
    session_count: int = 0
    project_count: int = 0

    class Config:
        from_attributes = True

class UserSessionDetailResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_name: str
    user_email: str
    machine_info: str
    created_at: datetime
    last_activity_at: datetime

    class Config:
        from_attributes = True

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
