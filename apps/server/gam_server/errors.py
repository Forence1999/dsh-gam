"""业务错误：服务层抛出，由 `main.py` 统一转换为 HTTP 错误响应。"""


class AppError(Exception):
    status_code = 400

    def __init__(self, detail: str) -> None:
        super().__init__(detail)
        self.detail = detail


class NotFoundError(AppError):
    status_code = 404


class ForbiddenError(AppError):
    status_code = 403


class ServiceUnavailableError(AppError):
    status_code = 503
