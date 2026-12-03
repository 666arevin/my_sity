// первое выпадающие меню
const ParentContainer = document.querySelector('.first-drop-menu');
const ButtonContainer = document.querySelector('#ai-models');
const DropMenu = document.querySelector('.first-drop-list');
const Button = document.querySelector('#choose-ai');


// второе выпадающее меню
// это общий контенйер нужен для добавления класса visible
const ParentContainer_2 = document.querySelector('.second-drop-menu');
// это контейнер с кнопкой, нужен для открытия списка
const ButtonContainer_2 = document.querySelector('#ai-mode');
// это сам список, нужен для получения текста выбранного пункта
const DropMenu_2 = document.querySelector('.second-drop-list');
// это кнопка, нужен для изменения текста на выбранный пункт
const Button_2 = document.querySelector('#choose-mode');
const Wrapper = document.querySelector('.wrapper');


/**
 * Открывает указанное меню и одновременно закрывает все другие открытые меню.
 * Предотвращает всплытие события, чтобы избежать мгновенного закрытия.
 * 
 * @param {MouseEvent} event - Объект события клика.
 * @param {HTMLElement} parent_container - DOM-элемент контейнера меню, которое нужно открыть.
 */
function OpenMenu(event, parent_container) {
    const isCurrentlyVisible = parent_container.classList.contains("visible");

    // Сначала полностью сбрасываем всё состояние всех меню, чтобы избежать конфликтов перекрытия
    ParentContainer.classList.remove("visible");
    ParentContainer_2.classList.remove("visible");

    // Если целевое меню не было уже открыто, добавляем класс видимости
    if (!isCurrentlyVisible) {
        parent_container.classList.add("visible");
    }

    event.stopPropagation();
}

/**
 * Закрывает конкретное меню путем удаления класса видимости.
 * 
 * @param {HTMLElement} parent_container - DOM-элемент контейнера меню, которое нужно закрыть.
 */
function CloseMenu(parent_container) {
    parent_container.classList.remove("visible");
}

/**
 * Обрабатывает событие выбора пункта из выпадающего списка.
 * Извлекает текстовое содержимое выбранного элемента и обновляет текст соответствующей кнопки.
 * 
 * @param {MouseEvent} event - Объект события клика.
 * @param {HTMLElement} parent_container - Контейнер текущего активного меню.
 * @param {HTMLElement} button - Элемент кнопки, текст которой должен быть обновлен.
 */
function ChooseListItem(event, parent_container, button) {
    // Ищем ближайший родительский элемент пункта меню (поддерживает оба типа классов)
    const item = event.target.closest('.drop-menu-item, .mode-menu-item');
    
    if (item) {
        // Получаем текстовое представление основного контента (.main-info)
        let TargetText = item.querySelector(".main-info").textContent;
        // Визуально обновляем кнопку выбранным значением
        button.textContent = TargetText;

        // Закрываем меню после успешного выбора
        CloseMenu(parent_container);
    }
}

/**
 * Глобальный обработчик для закрытия всех открытых меню при клике вне области выбора.
 * Используется как слушатель на уровне window.
 * 
 * @param {MouseEvent} event - Объект события клика.
 */
function CloseAllMenus(event) {
    // Если целью клика не является пункт меню, скрываем все активные контейнеры
    if (!event.target.closest('.drop-menu-item, .mode-menu-item')) {
        ParentContainer.classList.remove("visible");
        ParentContainer_2.classList.remove("visible");
    }
}


// вещаем слушатели
// слушатель который будет закрывать все меню
window.addEventListener('click', (event) => CloseAllMenus(event))
// Клик по контейнеру, который отвечает за открытие
ButtonContainer.addEventListener(
    'click',
     (event) => OpenMenu(
        event, ParentContainer
     ))
ButtonContainer_2.addEventListener(
    'click',
     (event) => OpenMenu(
        event, ParentContainer_2
     ))

// слушатель для списка
DropMenu.addEventListener(
    'click',
    (event) => ChooseListItem(
        event, ParentContainer, Button
    ))
DropMenu_2.addEventListener(
    'click',
    (event) => ChooseListItem(
        event, ParentContainer_2, Button_2
    ))
