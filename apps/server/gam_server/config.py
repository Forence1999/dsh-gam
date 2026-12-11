"""服务端配置：从环境变量与仓库根目录的 `.env` 读取，变量名统一以 `GAM_` 开头。"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="GAM_", env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://gam:gam@localhost:5432/gam"
    # 服务端对外地址，用于拼接 GitHub 回调地址
    public_url: str = "http://localhost:8787"
    github_client_id: str = ""
    github_client_secret: str = ""


settings = Settings()
