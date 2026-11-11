class AIError(Exception):
    """Ошибка при запросе к ИИ.

    Args:
        message (str): текст ошибки, который будет выводиться
        status_code (int, optional): статус код ошибки. Defaults to 500.
    """

    def __init__(self, message: str, status_code: int = 500):
        # передаем текст в Exception, чтобы он выводился в print(e)
        super().__init__(message)
        self.message = message
        self.status_code = status_code
