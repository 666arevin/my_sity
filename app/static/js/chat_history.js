// Находим наш список в HTML
const listContainer = document.getElementById('chat-history');


/**
 * Левая панель: история чатов, открытие чата из истории
 * и кнопка создания нового чата.
 */
class LeftBar {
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

		// Наполняем его внутренностями (шаблонная строка)
		li.innerHTML = chat.annotation + "<br><span class='chat-item-span'>" + chat.req_count + "</span>"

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
			let response = await fetch('/get_chats')

			// Очищаем список на всякий случай
			listContainer.innerHTML = '';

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
	 * @param {MouseEvent} event -> клик по истории чатов
	 */
	async OpenChat(event) {
		// ищем чат, по которому кликнули. closest нужен, чтобы клик
		// по тексту внутри чата (span) тоже открывал его
		const ChatItem = event.target.closest('.chat-item');
		if (!ChatItem || Animator.Appearing) {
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
	 * Снимает выделение с открытого чата в истории.
	 */
	DeactivateChat() {
		// проверяем нужно ли отключать какой то чат
		if (ChatArea.dataset.chatId) {
			let SelectedChat = ChatArea.dataset.chatId;

			// удаеляем класс активности чата
			document.querySelector(`#chat-${SelectedChat}`)?.classList.remove('active');
			delete ChatArea.dataset.chatId;
		}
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

// открытие чата по клику на него в истории
listContainer.addEventListener('click', (event) => SideBar.OpenChat(event));
// кнопка нового чата (CreateChatButton из textarea.js)
CreateChatButton.addEventListener('click', () => SideBar.Reset());

// Запускаем отрисовку
SideBar.RenderChats();
