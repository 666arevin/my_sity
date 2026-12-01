// Находим наш список в HTML
const listContainer = document.getElementById('chat-history');


/**
 * Левая панель: история чатов, открытие чата из истории
 * и кнопка создания нового чата.
 */
class LeftBar {
	constructor() {
		// чат (li), у которого сейчас открыто меню, null - меню закрыто
		this.OpenedMenu = null;
		this._initResizer();
	}

	/**
	 * Создает элемент чата (li.chat-item) и добавляет его в самое начало
	 * истории чатов.
	 *
	 * @param {{id: number, annotation: string, req_count: string}} chat -> данные чата
	 */
	RenderChatItem(chat) {
		// Создаем элемент списка li
		const li = document.createElement('li');
		li.className = 'chat-item'; // Даем класс для CSS
		li.id = 'chat-' + chat.id; // Даем id для взаимодействия

		// Название чата (обернуто в span)
		const annotationSpan = document.createElement('span');
		annotationSpan.textContent = chat.annotation;
		annotationSpan.className = 'chat-item-annotation';
		li.appendChild(annotationSpan);

		// Количество запросов (в span с классом chat-item-span)
		const reqCountSpan = document.createElement('span');
		reqCountSpan.className = 'chat-item-requests';
		reqCountSpan.textContent = chat.req_count;
		li.appendChild(reqCountSpan);

		// кнопка меню чата (три точки) в правом верхнем углу.
		const MenuButton = document.createElement('button');
		MenuButton.className = 'chat-item-menu';
		MenuButton.type = 'button';
		MenuButton.title = 'Действия с чатом';
		
		// Создаем три span внутри кнопки через createElement
		for (let i = 0; i < 3; i++) {
			MenuButton.appendChild(document.createElement('span'));
		}
		li.appendChild(MenuButton);

		// меню чата: 4 пункта поверх чата, появляется волной от трех точек.
		const MenuPanel = document.createElement('div');
		MenuPanel.className = 'chat-item-panel';

		const options = [
			{ action: 'rename', text: 'Переименовать' },
			{ action: 'pin', text: 'Закрепить' },
			{ action: 'delete', text: 'Удалить', extraClass: 'delete' },
			{ action: 'close', text: 'Назад' }
		];

		options.forEach(opt => {
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'chat-item-option' + (opt.extraClass ? ` ${opt.extraClass}` : '');
			btn.dataset.action = opt.action;
			btn.textContent = opt.text;
			MenuPanel.appendChild(btn);
		});
		li.appendChild(MenuPanel);

		// Кладем готовый li в начало нашего ul
		listContainer.prepend(li);
		listContainer.prepend(document.createElement('hr'));
	}

	/**
	 * Получает чаты с сервера и отрисовывает их в виде списка.
	 */
	async RenderChats() {
		try {
			// получаем чаты с сервера
			let response = await fetch('/get_chats', {method: "GET"})

			// Очищаем список навсякий случай
			listContainer.innerHTML = '';
			
			// если сервер ответил ошикбой
			if (!response.ok) {
				const ErrorJson = await response.json()

				const li = document.createElement('li');
				li.className = 'chat-item-error'; // Даем класс для CSS
				li.id = 'chat-error' // Даем id ошибки

				// Наполняем его внутренностями (шаблонная строка)
				li.innerHTML = "Ошибка загрузки чатов" + "<br><span class='chat-item-span'>" + "</span>"

				// Кладем готовый li внутрь нашего ul
				listContainer.appendChild(li);

				// логируем ошибку в консоль для отладки
				console.log(ErrorJson.error);

			} else {
				// распаковываем данные с сервера
				let Chats = await response.json()
				Chats = Chats.data

				// Пробегаемся по каждому чату в списке и отрисовываем его
				Chats.forEach(chat => this.RenderChatItem(chat));
			}

		} catch (error) {
			console.error('Ошибка при загрузке чатов:', error);
		}
	}

	/**
	 * Парсит markdown ответа ИИ из БД в html. Каждый тег верхнего уровня
	 * оборачивается в div.chunk-wrapper, как при стриминге.
	 *
	 * @param {string} markdown -> текст ответа ИИ в формате markdown
	 * @returns {Element[]} -> список оберток с html элементами
	 */
	ParseAIContent(markdown) {
		// парсим markdown в html (marked из parser.js)
		const html = marked.parse(markdown);
		// превращаем html строку в элементы (DParser из render.js)
		const doc = DParser.parseFromString(html, 'text/html');

		// оборачиваем каждый тег в отдельный элемент обертку
		return Array.from(doc.body.children).map(element => {
			// добавляем нужный класс, как при стриминге
			element.classList.add('content');

			// создаем элемент обертку
			const newChunk = document.createElement('div');
			newChunk.classList.add('chunk-wrapper');
			newChunk.classList.add('visible');
			newChunk.appendChild(element);

			return newChunk;
		});
	}

	/**
	 * Открывает чат из истории: загружает его сообщения с сервера
	 * и выводит их в окне чата.
	 *
	 * @param {HTMLElement} ChatItem -> чат (li), который открываем
	 */
	async OpenChat(ChatItem) {
		// пока окно переходит в режим чата, другой чат не открываем
		if (Animator.Appearing) {
			return;
		}
		// сбрасываем стриминг, если чат был создан во время стримнга ответа от ИИ
		Chat.Abort();

		// делаем окно чата активным, если оно еще не активно.
		// не ждем сразу: пока идет анимация, загружаем сообщения
		const Appearance = Animator.SmoothAppearance();
		// очищаем чат
		ChatArea.innerHTML = '';
		// получаем id чата
		let ChatId = ChatItem.id.split("-")[1];
		
		// сначала декативируем, если уже был выбран чат
		this.DeactivateChat()
		// делаем активным новый чат
		ChatItem.classList.add("active");
		// запоминаем id открытого чата в блоке чата (атрибут data-chat-id)
		ChatArea.dataset.chatId = ChatId;

		try {
			let ChatData = await fetch(
				'/get_chatdata', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ chat_id: Number(ChatId) })
			});
			// при ошибке сервер присылает {"error": str} вместо {"messages": [...]}
			if (!ChatData.ok) {
				const ErrorData = await ChatData.json();
				throw new Error(ErrorData.error);
			}
			// сервер присылает {"messages": [...]}, достаем список
			const { messages: Messages } = await ChatData.json();

			// ждем active: в скрытой chat-area высота сообщений равна 0
			await Appearance;

			Messages.forEach(mes => {
				if (mes.role == 'user') {
					renderUserInput(mes.content, mes.message_time);
				} else {
					// сообщение из БД: парсим markdown в html и сразу выводим
					const ParsedContent = this.ParseAIContent(mes.content);
					renderAIInput(mes.ai_v, ParsedContent);
				}
			});

			// последнее сообщение пользователя должно быть в самом верху чата,
			// как после отправки (SetSpacer из render.js)
			const MesId = GetMessegeId("user");
			const LastUserMessege = ChatArea.querySelector(`#UserMes-id-${MesId}`);
			if (LastUserMessege) {
				SetSpacer(LastUserMessege);
				ChatArea.scrollTop = ChatArea.scrollHeight;
			}
		} catch (error) {
			console.error('Ошибка при загрузке данных чата:', error);
		}
	}

	/**
	 * Обрабатывает клик по истории чатов: три точки открывают меню,
	 * пункт меню выполняет действие, клик по самому чату открывает его.
	 *
	 * @param {MouseEvent} event -> клик по истории чатов
	 */
	OnHistoryClick(event) {
		// проверка что клик на 3 точки, для открытия меню
		const MenuButton = event.target.closest('.chat-item-menu');
		if (MenuButton) {
			this.OpenChatMenu(MenuButton.closest('.chat-item'));
			return;
		}

		// проверям что клик на 1 из кнопок меню
		const Option = event.target.closest('.chat-item-option');
		if (Option) {
			this.OnMenuOption(Option);
			return;
		}

		// проверяем что клик на открытие чата
		const ChatItem = event.target.closest('.chat-item');
		if (ChatItem) {
			this.OpenChat(ChatItem);
		}
	}

	/**
	 * Открывает меню чата: от трех точек расходится волна
	 * и появляются пункты меню (анимация в left_bar.css).
	 *
	 * @param {HTMLElement} ChatItem -> чат (li), у которого открываем меню
	 */
	OpenChatMenu(ChatItem) {
		// одновременно открыто только одно меню
		this.CloseChatMenu();

		ChatItem.classList.add('menu-open');
		this.OpenedMenu = ChatItem;
	}

	/**
	 * Закрывает открытое меню чата, волна сворачивается обратно.
	 */
	CloseChatMenu() {
		this.OpenedMenu?.classList.remove('menu-open');
		this.OpenedMenu = null;
	}

	/**
	 * Удаляет чат из интерфейса и отправляет запрос на сервер.
	 * Если запрос не удался, элемент возвращается в список.
	 * 
	 * @param {HTMLElement} ChatItem -> элемент чата (li)
	 */
	async DeleteChat(ChatItem) {
		const chatId = ChatItem.id.split("-")[1];
		const hr = ChatItem.previousElementSibling;

		// 1. Скрываем элемент и линию (становится "None" / invisible)
		ChatItem.style.display = 'none';
		if (hr && hr.tagName === 'HR') hr.style.display = 'none';

		// 2. Отправляем запрос на сервер
		const success = await this._sendDeleteRequest(chatId);

		if (success) {
			// Если всё хорошо — удаляем совсем
			if (hr && hr.tagName === 'HR') hr.remove();
			ChatItem.remove();
		} else {
			// Если ошибка — возвращаем видимость
			ChatItem.style.display = '';
			if (hr && hr.tagName === 'HR') hr.style.display = '';
			alert('Не удалось удалить чат. Пожалуйста, попробуйте позже.');
		}
	}


	/**
	 * Вспомогательный метод: отправляет запрос на сервер.
	 * @param {string|number} chatId 
	 * @returns {Promise<boolean>} true если успешно, false иначе
	 */
	async _sendDeleteRequest(chatId) {
		try {
			const response = await fetch('/delete_chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ id: Number(chatId) })
			});

			return response.ok;
		} catch (error) {
			console.error('Ошибка при удалении чата на сервере:', error);
			return false;
		}
	}

	/**
	 * Выполняет действие пункта меню чата. Пока работает только "Назад",
	 * остальные пункты выводят действие в консоль.
	 *
	 * @param {HTMLElement} Option -> нажатый пункт меню (button с data-action)
	 */
	async OnMenuOption(Option) {
		const Action = Option.dataset.action;
		const ChatItem = Option.closest('.chat-item');

		// вызовы всех функций меню
		try {

			if (Action === 'close') {
				this.CloseChatMenu();
				return;
			}

			if (Action === 'delete') {
				await this.DeleteChat(ChatItem);
				return;
			}

			// заглушка: переименование, закрепление сделаем позже
			console.log(`Действие "${Action}" для чата ${ChatItem.id.split("-")[1]}`);
		} catch (error) {
			console.error('Ошибка при выполнении действия в меню:', error);
		}
	}

	/**
	 * Снимает выделение с открытого чата в истории.
	 */
	DeactivateChat() {
		// меню бывает только у активного чата, закрываем его
		this.CloseChatMenu();

		// проверяем нужно ли отключать какой то чат
		if (ChatArea.dataset.chatId) {
			let SelectedChat = ChatArea.dataset.chatId;

			// удаеляем класс активности чата
			document.querySelector(`#chat-${SelectedChat}`)?.classList.remove('active');
			delete ChatArea.dataset.chatId;
		}
	}

	/**
	 * Инициализация функции растягивания боковой панели.
	 * @private
	 */
	_initResizer() {
		// находим нужный контейнер
		const leftBar = document.querySelector('.left-bar');
		// находим уже существующую полоску в HTML
		const handle = document.querySelector('.resize-handle');

		let isDragging = false;
		let leftEdge = 0;

		// Функция синхронизации позиции полоски с краем left-bar
		function syncHandle() {
			const rect = leftBar.getBoundingClientRect();
			const parentRect = leftBar.parentElement.getBoundingClientRect();
			// Вычисляем позицию относительно родителя (.wrapper)
			// получаем расстояние от левого края wrapper до правого края left-bar
			handle.style.left = `${rect.right - parentRect.left}px`;
		};

		// Начальная позиция
		syncHandle();

		const onMouseDown = (e) => {
			isDragging = true;
			// Запоминаем левую границу панели в момент начала перетаскивания
			leftEdge = leftBar.getBoundingClientRect().left;
			handle.classList.add('active');
			document.body.style.cursor = 'col-resize';
			e.preventDefault();
		};

		const onMouseMove = (e) => {
			if (!isDragging) return;

			const targetWidth = e.clientX - leftEdge;
			const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
			const threshold = 8 * rootFontSize;
			const minVisibleWidth = 16 * rootFontSize;
			
			// условие, для схлопывание left-bar
			if (targetWidth < threshold) {
				// Полностью скрываем панель
				leftBar.style.width = '0px';
			} else {
				// Если ширина в диапазоне [8rem, 16rem], резко показываем 16rem.
				// Если больше 16rem — позволяем растягивать.
				const newWidth = Math.max(targetWidth, minVisibleWidth);
				leftBar.style.width = `${newWidth}px`;
			}

			syncHandle(); // Обновляем положение полоски при движении
		};

		const onMouseUp = () => {
			if (!isDragging) return;
			isDragging = false;
			handle.classList.remove('active');
			document.body.style.cursor = '';
		};

		handle.addEventListener('mousedown', onMouseDown);
		document.addEventListener('mousemove', onMouseMove);
		document.addEventListener('mouseup', onMouseUp);
	}

	/**
	 * Возвращает окно в начальное состояние (кнопка нового чата).
	 * Сам чат создается на сервере только при первом сообщении.
	 */
	Reset() {
		// пока окно переходит в режим чата, новый чат не создаем
		// (Animator из textarea.js)
		if (Animator.Appearing) {
			return;
		}
		// сбрасываем стриминг, если чат был создан во время стримнга ответа от ИИ
		Chat.Abort();
		// делаем не активным чат в истории
		this.DeactivateChat()

		ChatWrapper.classList.remove('active');
		// возвращаем блок ввода на место
		ChatBlock.classList.remove('lowering');
		ChatBlock.style.marginTop = '';
		// очищаем блок чата от старых сообщений и нижнего отступа
		ChatArea.innerHTML = '';
		ChatArea.style.removeProperty('--spacer');
		// возвращаем прозрачность из css (0), чтобы чат снова плавно появился
		ChatArea.style.opacity = '';
	}
}

const SideBar = new LeftBar();

// клик по истории чатов: открытие чата или работа с его меню
listContainer.addEventListener('click', (event) => SideBar.OnHistoryClick(event));
// клик в любом месте вне открытого меню закрывает его
document.addEventListener('click', (event) => {
	if (!event.target.closest('.chat-item.menu-open')) {
		SideBar.CloseChatMenu();
	}
});
// кнопка нового чата (CreateChatButton из textarea.js)
CreateChatButton.addEventListener('click', () => SideBar.Reset());

// Запускаем отрисовку
SideBar.RenderChats();
