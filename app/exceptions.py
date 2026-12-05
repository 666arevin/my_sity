class AIError(Exception):
    """Ошибка при запросе к ИИ.

    Args:
        message (str): текст ошибки, который будет выводиться
        status_code (int, optional): статус код ответа клиенту (с точки
            зрения нашего сервера, а не код OpenRouter). Defaults to 500.
    """

    def __init__(self, message: str, status_code: int = 500):
        # передаем текст в Exception, чтобы он выводился в print(e)
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class UnexpectedError(Exception):
    """Непредвиденная ошибка: ошибка в нашем коде или данные пришли
    не в том виде, в котором ожидались. Пользователю показывается
    общий текст, подробности пишутся в лог там, где ошибка поймана.

    Args:
        message (str, optional): текст ошибки для пользователя.
            Defaults to "Внутренняя ошибка сервера".
        status_code (int, optional): статус код ошибки. Defaults to 500.
    """

    def __init__(self, message: str = "Внутренняя ошибка сервера", status_code: int = 500):
        # передаем текст в Exception, чтобы он выводился в print(e)
        super().__init__(message)
        self.message = message
        self.status_code = status_code

class NonExistentModel(Exception):
    """Ошибка: выбранная ИИ модель не существует.

    Args:
        message (str): текст ошибки. Defaults to "Выбранная модель не найдена".
        status_code (int, optional): статус код ошибки. Defaults to 404.
    """

    def __init__(self, message: str = "Выбранная модель не найдена", status_code: int = 404):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
