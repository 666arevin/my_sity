from app.DataBase.connect import engine
from .models import Base
from sqlalchemy import orm, select, and_
from sqlalchemy.sql.expression import Select
from typing import Any, Callable
import logging
from app.utils import update_fields
from app.decorators import log_db_errors

# логгер этого модуля, настройки берутся из data/logging_config.json
logger = logging.getLogger(__name__)


"""В данном файле происходит точка соприкосновения данных и sqlalchemy orm.
Открывается сессия и готовые, обработанные данные сначла добавляются в класс
таблиц созданных в models, после чего отправляются в БД и комитятся."""

class DataBaseManager():
    def __init__(self):
        # шаблон сессии (не саамо подключение) для работы с данными в таблце
        self.session_obj = orm.sessionmaker(engine)

    def create_table(self) -> None:
        """Через сервисный класс по котрому строяться все orm
        таблицы, вызываем методы который создаст все таблице в
        базе данных
        """
        Base.metadata.create_all(engine)


    @log_db_errors
    def insert_data(self, table: type[Base], content: list[dict] = []) -> list[int]:
        """Функция принимает класс, который является таблицой,
        и вставляет в аналог этого обьекта информацию в SQL

        Args:
            table (Base): класс таблицы ORM.
            content (list[dict]): список со словарями данных.

        Raises:
            SQLAlchemyError: если не удалось сохранить данные в БД.

        Returns:
            list[int]: id вставленных строк, пустой список если данных нет.
        """
        # проверяем что на входе есть данные
        if not content:
            logger.info("%s нет данных для сохранения.", self.__class__.__qualname__)
            return []

        # распаковываем словарь как именнованные значения в таблицу orm
        # данные попадут в оперативную память python (методанные)
        data = [
            table(**data)
            for data in content
        ]

        # далее мы отправляем данные в БД и комитим их
        with self.session_obj.begin() as ses:
            ses.add_all(data)
            ses.flush()
            # id выдает БД при вставке, берем их пока сессия открыта
            ids = [row.id for row in data]

        return ids
    
    @log_db_errors
    def get_data(
            self,
            table: type[Base],
            sort: dict[str, Callable] = {},
            **kwargs
    ) -> list[Any]:
        """Функция получает данные из указанной
        таблицы

        Args:
            table (Base): Класс таблицы, который сущестует в БД.
            sort (dict): Словарь с правилами сортировки. Ключ это столбец
            а значение это функция asc или desc (направление соритровки).
            **kwargs: передаются правила для фильтрации данных

        Raises:
            SQLAlchemyError: если не удалось получить данные из БД.

        Returns:
            list: Список объектов таблицы.
        """
        table_1: Select = select(table)

        # создаем правила, фильтр
        rules = [
            getattr(table, key) == val
            for key, val in kwargs.items()
        ]

        # собираем правила
        sort_rules = [
            direction(getattr(table, key))
            for key, direction in sort.items()
        ]
    
        stmt = (
            table_1
            .where(and_(*rules))
            .order_by(*sort_rules)
        )
        
        # делаем запрос к БД
        with self.session_obj() as ses:
            # получаем результат списком
            res = ses.scalars(stmt).all()

        return res

        

    @log_db_errors
    def update_data(self, table: type[Base], data: dict[int, dict]) -> list[int]:
        """Функция обновляет значения в строках таблицы по их id.
        В каждой строке можно поменять несколько столбцов.

        Пример:
            update_data(Chat, {5: {"annotation": "Новое название", "req_count": 2}})
            в чате с id 5 столбец annotation станет "Новое название",
            а req_count станет 2.

        Args:
            table (Base): Класс таблицы ORM, у которой есть столбец id.
            data (dict): Словарь, где ключ это id строки (int или строка
            из цифр), а значение это словарь {название столбца: новое значение}.
            Если ключ не число, значение не словарь или пустой словарь,
            такая строка пропускается. Столбцы меняет update_fields из utils.py:
            несуществующие столбцы и id пропускаются.

        Raises:
            SQLAlchemyError: если не удалось обновить данные в БД.

        Returns:
            list[int]: id строк, в которых изменился хотя бы один столбец,
            пустой список если обновлять нечего.
        """
        updated_strings_ids = list()
        target_table: Select = select(table)

        # обрабатываем все id
        clean_data = {}
        for key, item in data.items():

            # делаем проверку и приводим данные к нужному формату
            is_integer = isinstance(key, int) or (isinstance(key, str) and key.isdigit())
            is_value_dict = isinstance(item, dict)

            if is_integer and is_value_dict and item:
                clean_data[int(key)] = item
            else:
                logger.warning("%s не удалось обработать ключ %s.", self.__class__.__qualname__, key)

        if not clean_data:
            logger.info("%s нет данных для обновления.", self.__class__.__qualname__)
            return []
                                

        # создаем правила
        stmt = (
            target_table
            .where(table.id.in_(clean_data.keys()))
        )

        with self.session_obj.begin() as ses:
            # получаем только нужные строки для вставки
            res = ses.scalars(stmt).all()

            # подставляем в модели нужные значения
            for row in res:
                fields_to_update = clean_data.get(row.id)

                # обновляем данные внутри сессии
                successful_update = update_fields(row, fields_to_update)

                # сохраняем id строки, только если в ней что-то изменилось
                if successful_update:
                    updated_strings_ids.append(row.id)

        return updated_strings_ids
       
