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

/**
 * Класс для динамической отрисовки каталога моделей ИИ.
 */
class ModelsRenderer {
    constructor(containerSelector, endpoint = '/get_models') {
        this.container = document.querySelector(containerSelector);
        this.endpoint = endpoint;
    }

    /**
     * Форматирует число контекста (например, 128000 -> 128k).
     */
    _formatContext(value) {
        if (!value || typeof value !== 'number') return '-';
        return value >= 1000 ? `${Math.round(value / 1000)}k` : value;
    }

    /**
     * Форматирует цену (округление до 2 знаков, обработка ошибок).
     */
    _formatPrice(price) {
        return (price === null || typeof price !== 'number' || price < 0 ? '-' : price.toFixed(2));
    }

    /**
     * Создает DOM-элемент строки модели.
     */
    _createRowElement(model) {
        const li = document.createElement('li');
        li.className = 'drop-menu-item table-row';

        // Сохраняем дополнительные поля в dataset
        li.dataset.inputModalities = JSON.stringify(model.input_modalities || []);
        li.dataset.supportedEfforts = JSON.stringify(model.supported_efforts || []);
        li.dataset.defaultEffort = model.default_effort || '';

        // Формируем контент для колонки Info. 
        // Иконка лежит в потоке для центровки, а .cell-link — абсолютный оверлей для клика.
        let infoContent = '';
        if (model.detailed_info_link) {
            infoContent = `<span class="more-info-icon">🔗</span><a href="${model.detailed_info_link}" target="_blank" class="cell-link"></a>`;
        } else {
            infoContent = '<span></span>'; // Пустое место для сохранения структуры
        }

        // Порядок согласно Варианту Б: name | prompt | completion | context | intelligence | info
        li.innerHTML = `
            <span class="main-info cell">${model.model_name}<a href="#" class="cell-link"></a></span>
            <span class="cell">${this._formatPrice(model.price_prompt_per_1m)} <a href="#" class="cell-link"></a></span>
            <span class="cell">${this._formatPrice(model.price_completion_per_1m)} <a href="#" class="cell-link"></a></span>
            <span class="cell">${this._formatContext(model.context_length)}<a href="#" class="cell-link"></a></span>
            <span class="cell">${model.intelligence_index ?? '-'} <a href="#" class="cell-link"></a></span>
            <span class="cell">${infoContent}</span>
        `;
        return li;
    }

    /**
     * Загружает данные и перерисовывает список.
     */
    async fetchAndRender() {
        try {
            const response = await fetch(this.endpoint);
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            
            const json = await response.json();
            const models = json.data || [];

            this.render(models);
        } catch (error) {
            console.error("ModelsRenderer: Ошибка при загрузке или рендеринге моделей:", error);
        }
    }

    /**
     * Рендерит массив моделей в контейнер.
     */
    render(models) {
        if (!this.container) {
            console.warn("ModelsRenderer: Контейнер не найден.");
            return;
        }

        // Удаляем все текущие элементы кроме заголовка (.table-header)
        const header = this.container.querySelector('.table-header');
        while (this.container.firstChild && this.container.firstChild !== header) {
            this.container.removeChild(this.container.firstChild);
        }

        // Добавляем новые строки
        models.forEach(model => {
            this.container.appendChild(this._createRowElement(model));
        });
    }
}

// Инициализация рендерера моделей после загрузки документа
document.addEventListener('DOMContentLoaded', () => {
    const modelsRenderer = new ModelsRenderer('.first-drop-list');
    modelsRenderer.fetchAndRender();
});
