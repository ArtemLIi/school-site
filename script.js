// ===== GOOGLE SHEETS =====
var SHEETS_URL = 'https://script.google.com/macros/s/AKfycbwvltE3UQVk9SY8GQZKq5DfR4tdnitU2KtB2nhUuV3LH5vihQ6MCeR4j5bJGhQRjl5p/exec';
var sheetsCache = {};

function sheetsFetchAll() {
    return fetch(SHEETS_URL)
        .then(function(r) { return r.json(); })
        .then(function(data) {
            sheetsCache = {};
            if (Array.isArray(data)) {
                data.forEach(function(row) {
                    try {
                        sheetsCache[row.key] = JSON.parse(row.value);
                    } catch (e) {
                        sheetsCache[row.key] = row.value;
                    }
                });
            }
            return sheetsCache;
        })
        .catch(function(err) {
            console.error('Sheets fetch error:', err);
            return sheetsCache;
        });
}

function loadAllData() {
    renderAll();
    sheetsFetchAll().then(function() {
        renderAll();
        refreshBoardFromSheets();
    });
}

function apiPost(action, payload) {
    var body = { action: action };
    if (payload) {
        for (var k in payload) {
            if (Object.prototype.hasOwnProperty.call(payload, k)) {
                body[k] = payload[k];
            }
        }
    }
    return fetch(SHEETS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body)
    }).then(function(r) { return r.json(); });
}

// ===== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =====
function esc(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeUrl(url) {
    var u = String(url || '').trim();
    if (!u) return '';
    if (/^(https?:|mailto:)/i.test(u)) return u;
    if (/^www\./i.test(u)) return 'https://' + u;
    if (/^data:image\//i.test(u)) return u;
    return '';
}

function parseLocalDate(dateStr) {
    if (!dateStr) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr));
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    var d = new Date(dateStr);
    return isNaN(d.getTime()) ? null : d;
}

function formatDate(dateStr) {
    var d = parseLocalDate(dateStr);
    if (!d) return '';
    return d.toLocaleDateString('ru-RU');
}

function formatDayMonth(dateStr) {
    var d = parseLocalDate(dateStr);
    if (!d) return '';
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

function todayString() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
}

function emptyState(text) {
    return '<div class="empty-state">' + text + '</div>';
}

// ===== СИСТЕМА АВТОРИЗАЦИИ =====
// Пароли хранятся и проверяются на сервере (Apps Script).
// На сайте остаются только токены сессий (действуют 6 часов):
// - teacherSessionToken — вход учителя (управление сайтом);
// - devConsoleToken — вход разработчика (консоль + все права учителя).
var TEACHER_TOKEN_KEY = 'teacherSessionToken';
var DEVELOPER_TOKEN_KEY = 'developerSessionToken';

function getTeacherToken() {
    return localStorage.getItem(TEACHER_TOKEN_KEY) || '';
}

function getDeveloperToken() {
    return localStorage.getItem(DEVELOPER_TOKEN_KEY) || '';
}

// Токен для действий учителя: разработчик тоже может их выполнять
function getAdminToken() {
    return getDeveloperToken() || getTeacherToken();
}

function isDeveloper() {
    return !!getDeveloperToken();
}

function isTeacher() {
    return !!getTeacherToken() || isDeveloper();
}

function isAdmin() {
    return isTeacher();
}

function loginWithPassword(password, scope) {
    scope = scope === 'developer' ? 'developer' : 'teacher';
    return apiPost('login', { password: password, scope: scope }).then(function(res) {
        if (!res || !res.ok || !res.token) {
            var err = new Error('login failed');
            err.code = res && res.error ? res.error : 'unknown';
            throw err;
        }
        if (scope === 'developer') {
            localStorage.setItem(DEVELOPER_TOKEN_KEY, res.token);
        } else {
            localStorage.setItem(TEACHER_TOKEN_KEY, res.token);
        }
        localStorage.removeItem('teacherAuth');
        renderAll();
        return res;
    });
}

function handleApiError(res) {
    if (res && (res.error === 'auth' || res.error === 'forbidden')) {
        localStorage.removeItem(TEACHER_TOKEN_KEY);
        localStorage.removeItem(DEVELOPER_TOKEN_KEY);
        renderAll();
        var consoleSection = document.getElementById('console');
        if (consoleSection && consoleSection.classList.contains('active')) {
            renderConsole();
        } else {
            showLogin();
        }
    }
    return res;
}

function showLogin() {
    document.getElementById('login-modal').classList.add('active');
    var passInput = document.getElementById('teacher-password');
    passInput.value = '';
    passInput.type = 'password';
    var toggleBtn = document.querySelector('.toggle-password');
    if (toggleBtn) toggleBtn.textContent = '👁';
    document.getElementById('login-error').style.display = 'none';
    setTimeout(function() { passInput.focus(); }, 50);
}

function closeLogin() {
    document.getElementById('login-modal').classList.remove('active');
}

function doLogin() {
    var passInput = document.getElementById('teacher-password');
    var pass = passInput.value;
    var errorEl = document.getElementById('login-error');
    errorEl.style.display = 'none';
    if (!pass) {
        errorEl.textContent = 'Введите пароль!';
        errorEl.style.display = 'block';
        return;
    }
    loginWithPassword(pass, 'teacher').then(function() {
        closeLogin();
    }).catch(function(err) {
        errorEl.textContent = (err && err.code === 'wrong_password')
            ? 'Неверный пароль учителя!'
            : 'Не удалось войти. Проверьте соединение.';
        errorEl.style.display = 'block';
        var wrap = document.querySelector('.password-wrapper');
        if (wrap) {
            wrap.classList.remove('shake');
            void wrap.offsetWidth;
            wrap.classList.add('shake');
        }
    });
}

// Выход учителя (не затрагивает сессию разработчика)
function logoutTeacher() {
    var token = getTeacherToken();
    localStorage.removeItem(TEACHER_TOKEN_KEY);
    localStorage.removeItem('teacherAuth');
    renderAll();
    if (token) {
        apiPost('logout', { token: token }).catch(function() {});
    }
}

// Выход разработчика из консоли
function logoutDeveloper() {
    var token = getDeveloperToken();
    localStorage.removeItem(DEVELOPER_TOKEN_KEY);
    renderAll();
    if (token) {
        apiPost('logout', { token: token }).catch(function() {});
    }
}

// Полный выход (кнопка «Выйти» в шапке)
function logout() {
    var teacherToken = getTeacherToken();
    var devToken = getDeveloperToken();
    localStorage.removeItem(TEACHER_TOKEN_KEY);
    localStorage.removeItem(DEVELOPER_TOKEN_KEY);
    localStorage.removeItem('teacherAuth');
    renderAll();
    if (teacherToken) apiPost('logout', { token: teacherToken }).catch(function() {});
    if (devToken) apiPost('logout', { token: devToken }).catch(function() {});
}

function togglePassword() {
    var passInput = document.getElementById('teacher-password');
    var toggleBtn = document.querySelector('.toggle-password');
    if (passInput.type === 'password') {
        passInput.type = 'text';
        toggleBtn.textContent = '✕';
        toggleBtn.setAttribute('aria-label', 'Скрыть пароль');
    } else {
        passInput.type = 'password';
        toggleBtn.textContent = '👁';
        toggleBtn.setAttribute('aria-label', 'Показать пароль');
    }
}

document.addEventListener('click', function(e) {
    if (e.target.id === 'login-modal') closeLogin();
});

document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        var modal = document.getElementById('login-modal');
        if (modal && modal.classList.contains('active')) closeLogin();
        closeMenu();
    }
});

var teacherPasswordInput = document.getElementById('teacher-password');
if (teacherPasswordInput) {
    teacherPasswordInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            doLogin();
        }
    });
}

var consolePasswordInput = document.getElementById('console-password');
if (consolePasswordInput) {
    consolePasswordInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            consoleLogin();
        }
    });
}

// ===== НАВИГАЦИЯ =====
function toggleMenu() {
    var navLinks = document.querySelector('.nav-links');
    var hamburger = document.querySelector('.hamburger');
    var opened = navLinks.classList.toggle('active');
    document.body.classList.toggle('menu-open', opened);
    if (hamburger) hamburger.setAttribute('aria-expanded', opened ? 'true' : 'false');
}

function closeMenu() {
    var navLinks = document.querySelector('.nav-links');
    if (navLinks) navLinks.classList.remove('active');
    var hamburger = document.querySelector('.hamburger');
    if (hamburger) hamburger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
}

// На десктопе выезжающее меню не нужно: закрываем при расширении окна
window.addEventListener('resize', function() {
    if (window.innerWidth > 768) closeMenu();
});

function navigateTo(target) {
    var section = document.getElementById(target);
    if (!section) return;
    document.querySelectorAll('.section').forEach(function(s) {
        s.classList.remove('active');
    });
    section.classList.add('active');

    document.querySelectorAll('.nav-links a').forEach(function(a) {
        var isActive = a.getAttribute('href') === '#' + target;
        a.classList.toggle('active', isActive);
        if (isActive) {
            a.setAttribute('aria-current', 'page');
        } else {
            a.removeAttribute('aria-current');
        }
    });

    closeMenu();

    if (target === 'board-draw') {
        requestAnimationFrame(function() { initBoard(); });
        sheetsFetchAll().then(function() { refreshBoardFromSheets(); });
    }

    if (target === 'console' && isDeveloper()) {
        loadConsoleLog();
    }

    window.scrollTo(0, 0);
}

document.querySelectorAll('a[href^="#"]').forEach(function(link) {
    link.addEventListener('click', function(e) {
        var target = this.getAttribute('href').slice(1);
        if (!document.getElementById(target)) return;
        e.preventDefault();
        navigateTo(target);
    });
});

document.addEventListener('click', function(e) {
    var navLinks = document.querySelector('.nav-links');
    if (navLinks && navLinks.classList.contains('active') && !e.target.closest('header')) {
        closeMenu();
    }
});

// ===== ТЁМНАЯ ТЕМА =====
function toggleTheme() {
    var body = document.body;
    var btn = document.querySelector('.theme-toggle');
    if (body.getAttribute('data-theme') === 'dark') {
        body.removeAttribute('data-theme');
        btn.textContent = '🌙';
        btn.setAttribute('aria-label', 'Включить тёмную тему');
        localStorage.setItem('theme', 'light');
    } else {
        body.setAttribute('data-theme', 'dark');
        btn.textContent = '☀️';
        btn.setAttribute('aria-label', 'Включить светлую тему');
        localStorage.setItem('theme', 'dark');
    }
}

if (localStorage.getItem('theme') === 'dark') {
    document.body.setAttribute('data-theme', 'dark');
    var themeBtn = document.querySelector('.theme-toggle');
    if (themeBtn) {
        themeBtn.textContent = '☀️';
        themeBtn.setAttribute('aria-label', 'Включить светлую тему');
    }
}

// ===== ОБЩИЕ ФУНКЦИИ ДАННЫХ =====
var SECTION_LABELS = {
    announcements: 'Объявления',
    events: 'Календарь',
    homework: 'Домашнее задание',
    polls: 'Опросы',
    resources: 'Библиотека',
    achievements: 'Достижения',
    competitions: 'Конкурсы',
    photos: 'Фото',
    schedule: 'Расписание',
    birthdays: 'Именинники',
    ratings: 'Рейтинг',
    board: 'Доска'
};

function getData(key) {
    return Array.isArray(sheetsCache[key]) ? sheetsCache[key] : [];
}

function setData(key, data, summary) {
    sheetsCache[key] = data;
    if (!isAdmin()) return;
    apiPost('set', {
        token: getAdminToken(),
        key: key,
        value: data,
        summary: summary || ('Изменён раздел: ' + (SECTION_LABELS[key] || key))
    }).then(function(res) {
        if (res && !res.ok) handleApiError(res);
    }).catch(function(err) {
        console.error('Save error:', err);
    });
}

function deleteItem(key, index) {
    if (!isAdmin()) return;
    var data = getData(key).slice();
    if (index < 0 || index >= data.length) return;
    data.splice(index, 1);
    setData(key, data, 'Удалена запись из раздела «' + (SECTION_LABELS[key] || key) + '»');
    renderAll();
}

function closePoll(key, index) {
    if (!isAdmin()) return;
    var data = getData(key).slice();
    if (!data[index]) return;
    data[index].closed = !data[index].closed;
    setData(key, data, data[index].closed
        ? 'Опрос «' + String(data[index].question || '').slice(0, 60) + '» закрыт'
        : 'Опрос «' + String(data[index].question || '').slice(0, 60) + '» открыт');
    renderPolls();
}

// ===== ДОСКА ОБЪЯВЛЕНИЙ =====
function addAnnouncement() {
    if (!isAdmin()) return;
    var el = document.getElementById('announcement-text');
    var text = el.value.trim();
    if (!text) {
        el.focus();
        return;
    }
    var data = getData('announcements');
    data.unshift({ text: text, date: new Date().toISOString() });
    setData('announcements', data, 'Опубликовано объявление');
    el.value = '';
    renderAnnouncements();
}

function renderAnnouncements() {
    var data = getData('announcements');
    var container = document.getElementById('announcements');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Объявлений пока нет');
        return;
    }
    container.innerHTML = '';
    data.forEach(function(item, i) {
        var div = document.createElement('div');
        div.className = 'card';
        div.innerHTML = '<div class="card-header"><span class="card-date">' + esc(formatDate(item.date)) + '</span>' +
            (isAdmin() ? '<button class="delete-btn" onclick="deleteItem(\'announcements\', ' + i + ')" aria-label="Удалить">✕</button>' : '') +
            '</div><p class="card-text">' + esc(item.text) + '</p>';
        container.appendChild(div);
    });
}

// ===== КАЛЕНДАРЬ =====
function addEvent() {
    if (!isAdmin()) return;
    var date = document.getElementById('event-date').value;
    var title = document.getElementById('event-title').value.trim();
    var type = document.getElementById('event-type').value;
    if (!date || !title) {
        alert('Укажите дату и название события!');
        return;
    }
    var data = getData('events');
    data.push({ date: date, title: title, type: type });
    setData('events', data, 'Добавлено событие: ' + title);
    document.getElementById('event-date').value = '';
    document.getElementById('event-title').value = '';
    renderEvents();
}

function renderEvents() {
    var data = getData('events');
    var container = document.getElementById('calendar-events');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Событий пока нет');
        return;
    }
    var typeLabels = { control: '📝 Контрольная', project: '📁 Проект', holiday: '🎉 Праздник', vacation: '🏖 Каникулы' };
    var items = data.map(function(item, index) {
        return { item: item, index: index };
    });
    items.sort(function(a, b) {
        var da = parseLocalDate(a.item.date);
        var db = parseLocalDate(b.item.date);
        return (da ? da.getTime() : 0) - (db ? db.getTime() : 0);
    });
    var today = todayString();
    container.innerHTML = '';
    items.forEach(function(entry) {
        var item = entry.item;
        var type = typeLabels[item.type] ? item.type : 'control';
        var div = document.createElement('div');
        div.className = 'card event-card event-' + type + (item.date && item.date < today ? ' is-past' : '');
        div.innerHTML = '<div class="card-header"><span class="card-date">' + esc(formatDate(item.date)) + ' — ' + (typeLabels[item.type] || '') + '</span>' +
            (isAdmin() ? '<button class="delete-btn" onclick="deleteItem(\'events\', ' + entry.index + ')" aria-label="Удалить">✕</button>' : '') +
            '</div><p class="card-text">' + esc(item.title) + '</p>';
        container.appendChild(div);
    });
}

// ===== ДОМАШНЕЕ ЗАДАНИЕ =====
function addHomework() {
    if (!isAdmin()) return;
    var subject = document.getElementById('hw-subject').value.trim();
    var date = document.getElementById('hw-date').value;
    var text = document.getElementById('hw-text').value.trim();
    if (!subject || !text) {
        alert('Укажите предмет и задание!');
        return;
    }
    var data = getData('homework');
    data.unshift({ subject: subject, date: date, text: text });
    setData('homework', data, 'Добавлено ДЗ по предмету: ' + subject);
    document.getElementById('hw-subject').value = '';
    document.getElementById('hw-date').value = '';
    document.getElementById('hw-text').value = '';
    renderHomework();
}

function renderHomework() {
    var data = getData('homework');
    var container = document.getElementById('homework-list');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Домашнего задания пока нет');
        return;
    }
    container.innerHTML = '';
    data.forEach(function(item, i) {
        var div = document.createElement('div');
        div.className = 'card';
        div.innerHTML = '<div class="card-header"><strong>' + esc(item.subject) + '</strong>' +
            '<span class="card-date">' + (item.date ? 'до ' + esc(formatDate(item.date)) : 'Без срока') + '</span>' +
            (isAdmin() ? '<button class="delete-btn" onclick="deleteItem(\'homework\', ' + i + ')" aria-label="Удалить">✕</button>' : '') +
            '</div><p class="card-text">' + esc(item.text) + '</p>';
        container.appendChild(div);
    });
}

// ===== ОПРОСЫ =====
function addPollOption() {
    var container = document.getElementById('poll-options');
    if (container.children.length >= 10) return;
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'poll-option-input';
    input.placeholder = 'Вариант ' + (container.children.length + 1);
    container.appendChild(input);
    input.focus();
}

function createPoll() {
    if (!isAdmin()) return;
    var question = document.getElementById('poll-question').value.trim();
    var optionInputs = document.querySelectorAll('.poll-option-input');
    var options = [];
    for (var i = 0; i < optionInputs.length; i++) {
        if (optionInputs[i].value.trim()) options.push(optionInputs[i].value.trim());
    }
    if (!question || options.length < 2) {
        alert('Введите вопрос и минимум два варианта ответа!');
        return;
    }
    var data = getData('polls');
    var votes = [];
    for (var j = 0; j < options.length; j++) votes.push(0);
    data.unshift({
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        question: question,
        options: options,
        votes: votes,
        closed: false
    });
    setData('polls', data, 'Создан опрос: ' + question);
    document.getElementById('poll-question').value = '';
    for (var k = 0; k < optionInputs.length; k++) optionInputs[k].value = '';
    renderPolls();
}

function pollKey(poll) {
    return poll.id ? 'id:' + poll.id : 'legacy:' + poll.question;
}

function getVotedPolls() {
    try {
        var parsed = JSON.parse(localStorage.getItem('votedPolls') || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function hasVoted(key) {
    return getVotedPolls().indexOf(key) !== -1;
}

function markVoted(key) {
    var voted = getVotedPolls();
    if (voted.indexOf(key) === -1) {
        voted.push(key);
        localStorage.setItem('votedPolls', JSON.stringify(voted));
    }
}

function renderPolls() {
    var data = getData('polls');
    var container = document.getElementById('polls-container');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Опросов пока нет');
        return;
    }
    container.innerHTML = '';
    data.forEach(function(poll, pi) {
        var votes = Array.isArray(poll.votes) ? poll.votes : [];
        var options = Array.isArray(poll.options) ? poll.options : [];
        var total = votes.reduce(function(a, b) { return a + (Number(b) || 0); }, 0);
        var key = pollKey(poll);
        var voted = hasVoted(key);
        var canVote = !poll.closed && !voted;

        var div = document.createElement('div');
        div.className = 'card';

        var statusHtml = poll.closed
            ? '<span class="badge badge-muted">Опрос закрыт</span>'
            : (voted ? '<span class="badge badge-success">Вы проголосовали</span>' : '<span class="badge">Идёт голосование</span>');

        var html = '<div class="card-header"><p class="poll-question"><strong>' + esc(poll.question) + '</strong></p>' + statusHtml + '</div>';

        for (var i = 0; i < options.length; i++) {
            var count = Number(votes[i]) || 0;
            var pct = total > 0 ? Math.round(count / total * 100) : 0;
            html += '<div class="poll-option' + (canVote ? ' clickable' : '') + '"' +
                (canVote ? ' onclick="votePoll(' + pi + ', ' + i + ')"' : '') + '>' +
                '<span class="poll-option-text">' + esc(options[i]) + '</span>' +
                '<span class="poll-option-pct">' + pct + '% · ' + count + ' гол.</span>' +
                '<div class="poll-progress"><div class="poll-progress-bar" style="width:' + pct + '%"></div></div>' +
                '</div>';
        }

        if (isAdmin()) {
            html += '<div class="card-actions">' +
                '<button class="btn-secondary" onclick="closePoll(\'polls\', ' + pi + ')">' + (poll.closed ? 'Открыть' : 'Закрыть') + '</button>' +
                '<button class="delete-btn" onclick="deleteItem(\'polls\', ' + pi + ')">Удалить</button>' +
                '</div>';
        }

        div.innerHTML = html;
        container.appendChild(div);
    });
}

function votePoll(pi, oi) {
    var data = getData('polls');
    var poll = data[pi];
    if (!poll || poll.closed) return;
    var key = pollKey(poll);
    if (hasVoted(key)) return;
    if (!Array.isArray(poll.votes)) {
        poll.votes = (poll.options || []).map(function() { return 0; });
    }
    poll.votes[oi] = (Number(poll.votes[oi]) || 0) + 1;
    markVoted(key);
    sheetsCache['polls'] = data;
    renderPolls();
    // Голосование доступно всем — отдельное публичное действие на сервере
    apiPost('pollVote', {
        pollId: poll.id || '',
        question: poll.question,
        optionIndex: oi
    }).catch(function(err) {
        console.error('Vote error:', err);
    });
}

// ===== БИБЛИОТЕКА =====
function addResource() {
    if (!isAdmin()) return;
    var title = document.getElementById('resource-title').value.trim();
    var url = document.getElementById('resource-url').value.trim();
    var type = document.getElementById('resource-type').value;
    if (!title || !url) {
        alert('Укажите название и ссылку!');
        return;
    }
    var data = getData('resources');
    data.push({ title: title, url: url, type: type });
    setData('resources', data, 'Добавлен ресурс: ' + title);
    document.getElementById('resource-title').value = '';
    document.getElementById('resource-url').value = '';
    renderResources();
}

function renderResources() {
    var data = getData('resources');
    var container = document.getElementById('resources-container');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Ресурсов пока нет');
        return;
    }
    var typeLabels = { site: '🌐 Сайт', video: '🎬 Видео', notes: '📝 Конспект', prep: '📖 Подготовка' };
    container.innerHTML = '';
    data.forEach(function(item, i) {
        var div = document.createElement('div');
        div.className = 'card resource-card';
        var href = safeUrl(item.url);
        var linkHtml = href
            ? '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer" class="resource-link">' + esc(item.title) + '</a>'
            : '<span class="resource-link">' + esc(item.title) + '</span>';
        div.innerHTML = '<div>' + linkHtml + '<span class="resource-type">' + (typeLabels[item.type] || '') + '</span></div>' +
            (isAdmin() ? '<button class="delete-btn" onclick="deleteItem(\'resources\', ' + i + ')" aria-label="Удалить">✕</button>' : '');
        container.appendChild(div);
    });
}

// ===== ФОТО =====
function addPhoto() {
    if (!isAdmin()) return;
    var title = document.getElementById('photo-title').value.trim();
    var url = document.getElementById('photo-url').value.trim();
    if (!title || !url) {
        alert('Укажите название и ссылку на фото!');
        return;
    }
    var data = getData('photos');
    data.unshift({ title: title, url: url, date: new Date().toISOString() });
    setData('photos', data, 'Добавлено фото: ' + title);
    document.getElementById('photo-title').value = '';
    document.getElementById('photo-url').value = '';
    renderPhotos();
}

function renderPhotos() {
    var data = getData('photos');
    var container = document.getElementById('photos-container');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Фото пока нет');
        return;
    }
    container.innerHTML = '';
    data.forEach(function(item, i) {
        var div = document.createElement('div');
        div.className = 'card photo-card';
        var src = safeUrl(item.url);
        div.innerHTML = (src ? '<img src="' + esc(src) + '" alt="' + esc(item.title) + '" loading="lazy" onerror="this.parentElement.classList.add(\'img-broken\'); this.remove();">' : '') +
            '<div class="photo-fallback">🖼️<span>Фото недоступно</span></div>' +
            '<div class="photo-body"><strong>' + esc(item.title) + '</strong>' +
            (isAdmin() ? '<button class="delete-btn" onclick="deleteItem(\'photos\', ' + i + ')" aria-label="Удалить">✕</button>' : '') +
            '</div>';
        container.appendChild(div);
    });
}

// ===== ДОСТИЖЕНИЯ =====
function addAchievement() {
    if (!isAdmin()) return;
    var title = document.getElementById('achievement-title').value.trim();
    var desc = document.getElementById('achievement-desc').value.trim();
    if (!title) {
        alert('Укажите название достижения!');
        return;
    }
    var data = getData('achievements');
    data.unshift({ title: title, desc: desc });
    setData('achievements', data, 'Добавлено достижение: ' + title);
    document.getElementById('achievement-title').value = '';
    document.getElementById('achievement-desc').value = '';
    renderAchievements();
}

function renderAchievements() {
    var data = getData('achievements');
    var container = document.getElementById('achievements-list');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Достижений пока нет');
        return;
    }
    container.innerHTML = '';
    data.forEach(function(item, i) {
        var div = document.createElement('div');
        div.className = 'card achievement-card';
        div.innerHTML = '<div class="card-header"><strong>🏅 ' + esc(item.title) + '</strong>' +
            (isAdmin() ? '<button class="delete-btn" onclick="deleteItem(\'achievements\', ' + i + ')" aria-label="Удалить">✕</button>' : '') +
            '</div>' + (item.desc ? '<p class="card-text">' + esc(item.desc) + '</p>' : '');
        container.appendChild(div);
    });
}

// ===== КОНКУРСЫ =====
function addCompetition() {
    if (!isAdmin()) return;
    var title = document.getElementById('competition-title').value.trim();
    var points = parseInt(document.getElementById('competition-points').value, 10) || 0;
    if (!title) {
        alert('Укажите название конкурса!');
        return;
    }
    var data = getData('competitions');
    data.push({ title: title, points: points });
    setData('competitions', data, 'Добавлен конкурс: ' + title);
    document.getElementById('competition-title').value = '';
    document.getElementById('competition-points').value = '';
    renderCompetitions();
}

function renderCompetitions() {
    var data = getData('competitions');
    var container = document.getElementById('competitions-list');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Конкурсов пока нет');
        return;
    }
    var items = data.map(function(item, index) {
        return { item: item, index: index };
    });
    items.sort(function(a, b) {
        return (Number(b.item.points) || 0) - (Number(a.item.points) || 0);
    });
    container.innerHTML = '';
    items.forEach(function(entry) {
        var item = entry.item;
        var div = document.createElement('div');
        div.className = 'card competition-card';
        div.innerHTML = '<div class="card-header"><strong>' + esc(item.title) + '</strong>' +
            '<span class="competition-points">' + esc(item.points) + ' баллов</span>' +
            (isAdmin() ? '<button class="delete-btn" onclick="deleteItem(\'competitions\', ' + entry.index + ')" aria-label="Удалить">✕</button>' : '') +
            '</div>';
        container.appendChild(div);
    });
}

// ===== РАСПИСАНИЕ =====
function addSchedule() {
    if (!isAdmin()) return;
    var day = document.getElementById('schedule-day').value;
    var lesson = parseInt(document.getElementById('schedule-lesson').value, 10);
    var subject = document.getElementById('schedule-subject').value;

    if (!day || !lesson || lesson < 1 || lesson > 8 || !subject) {
        alert('Заполните все поля корректно (номер урока от 1 до 8)!');
        return;
    }

    var data = getData('schedule');
    var existing = null;
    for (var i = 0; i < data.length; i++) {
        if (data[i].day === day && Number(data[i].lesson) === lesson) {
            existing = data[i];
            break;
        }
    }
    if (existing) {
        existing.subject = subject;
    } else {
        data.push({ day: day, lesson: lesson, subject: subject });
    }
    setData('schedule', data, 'Расписание: ' + day + ', урок ' + lesson + ' — ' + subject);

    document.getElementById('schedule-lesson').value = '';
    document.getElementById('schedule-subject').value = '';
    renderSchedule();
}

function renderSchedule() {
    var data = getData('schedule');
    var container = document.getElementById('schedule-container');
    if (!container) return;
    var dayOrder = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
    container.innerHTML = '';
    var hasAny = false;

    dayOrder.forEach(function(day) {
        var lessons = [];
        data.forEach(function(item, index) {
            if (item.day === day) lessons.push({ item: item, index: index });
        });
        if (!lessons.length) return;
        hasAny = true;

        lessons.sort(function(a, b) {
            return (Number(a.item.lesson) || 0) - (Number(b.item.lesson) || 0);
        });

        var div = document.createElement('div');
        div.className = 'schedule-day-card';

        var lessonsHtml = '';
        lessons.forEach(function(entry) {
            lessonsHtml += '<div class="schedule-lesson">' +
                '<span class="lesson-number">' + esc(entry.item.lesson) + '</span>' +
                '<span class="lesson-subject">' + esc(entry.item.subject) + '</span>' +
                (isAdmin() ? '<button class="schedule-delete-btn" onclick="deleteSchedule(' + entry.index + ')" aria-label="Удалить урок">✕</button>' : '') +
                '</div>';
        });

        div.innerHTML = '<div class="schedule-day-header"><strong>' + esc(day) + '</strong></div>' + lessonsHtml;
        container.appendChild(div);
    });

    if (!hasAny) {
        container.innerHTML = emptyState('Расписание пока не заполнено');
    }
}

function deleteSchedule(index) {
    if (!isAdmin()) return;
    var data = getData('schedule').slice();
    if (index < 0 || index >= data.length) return;
    data.splice(index, 1);
    setData('schedule', data, 'Удалён урок из расписания');
    renderSchedule();
}

// ===== ИМЕНИННИКИ =====
function addBirthday() {
    if (!isAdmin()) return;
    var name = document.getElementById('birthday-name').value.trim();
    var date = document.getElementById('birthday-date').value;
    if (!name || !date) {
        alert('Укажите имя и дату рождения!');
        return;
    }
    var data = getData('birthdays');
    data.push({ name: name, date: date });
    setData('birthdays', data, 'Добавлен именинник: ' + name);
    document.getElementById('birthday-name').value = '';
    document.getElementById('birthday-date').value = '';
    renderBirthdays();
}

function renderBirthdays() {
    var data = getData('birthdays');
    var container = document.getElementById('birthdays-container');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Именинников пока нет');
        return;
    }

    var today = new Date();
    today.setHours(0, 0, 0, 0);

    var items = data.map(function(item, index) {
        var d = parseLocalDate(item.date);
        var daysUntil = Infinity;
        if (d) {
            var next = new Date(today.getFullYear(), d.getMonth(), d.getDate());
            if (next < today) next.setFullYear(today.getFullYear() + 1);
            daysUntil = Math.round((next.getTime() - today.getTime()) / 86400000);
        }
        return { item: item, index: index, daysUntil: daysUntil };
    });

    items.sort(function(a, b) {
        return a.daysUntil - b.daysUntil;
    });

    container.innerHTML = '';
    items.forEach(function(entry) {
        var item = entry.item;
        var badge = '';
        if (entry.daysUntil === 0) {
            badge = '<span class="birthday-badge">Сегодня! 🎉</span>';
        } else if (entry.daysUntil > 0 && entry.daysUntil <= 7) {
            badge = '<span class="birthday-badge">Через ' + entry.daysUntil + ' дн.</span>';
        }
        var div = document.createElement('div');
        div.className = 'card birthday-card';
        div.innerHTML = '<p class="card-text">🎂 ' + esc(item.name) + '</p>' + badge +
            '<p class="birthday-date">' + esc(formatDayMonth(item.date)) + '</p>' +
            (isAdmin() ? '<div class="card-actions"><button class="delete-btn" onclick="deleteItem(\'birthdays\', ' + entry.index + ')" aria-label="Удалить">✕</button></div>' : '');
        container.appendChild(div);
    });
}

// ===== РЕЙТИНГ =====
function addRating() {
    if (!isAdmin()) return;
    var name = document.getElementById('rating-name').value.trim();
    var subject = document.getElementById('rating-subject').value.trim();
    var score = parseInt(document.getElementById('rating-score').value, 10);
    if (!name || !subject || isNaN(score)) {
        alert('Заполните все поля!');
        return;
    }
    if (score < 0) score = 0;
    if (score > 100) score = 100;
    var data = getData('ratings');
    data.push({ name: name, subject: subject, score: score });
    setData('ratings', data, 'Добавлена оценка в рейтинг: ' + name + ' — ' + subject + ' (' + score + ')');
    document.getElementById('rating-name').value = '';
    document.getElementById('rating-subject').value = '';
    document.getElementById('rating-score').value = '';
    renderRatings();
}

function renderRatings() {
    var data = getData('ratings');
    var container = document.getElementById('rating-container');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Оценок для рейтинга пока нет');
        return;
    }
    var subjects = {};
    data.forEach(function(item) {
        if (!subjects[item.subject]) subjects[item.subject] = [];
        subjects[item.subject].push(Number(item.score) || 0);
    });
    var results = [];
    for (var subject in subjects) {
        if (!Object.prototype.hasOwnProperty.call(subjects, subject)) continue;
        var scores = subjects[subject];
        var avg = (scores.reduce(function(a, b) { return a + b; }, 0) / scores.length).toFixed(1);
        results.push({ subject: subject, avg: avg, count: scores.length });
    }
    results.sort(function(a, b) { return parseFloat(b.avg) - parseFloat(a.avg); });
    container.innerHTML = '';
    results.forEach(function(item, i) {
        var div = document.createElement('div');
        div.className = 'card';
        div.innerHTML = '<div class="card-header"><strong>' + (i + 1) + '. ' + esc(item.subject) + '</strong>' +
            '<span class="card-date">Средний балл: ' + esc(item.avg) + ' (' + item.count + ' оценок)</span></div>';
        container.appendChild(div);
    });
}

// ===== КАЛЬКУЛЯТОР ОЦЕНОК (локально у каждого ученика) =====
var LOCAL_GRADES_KEY = 'class_grades_local';

function getLocalGrades() {
    try {
        var parsed = JSON.parse(localStorage.getItem(LOCAL_GRADES_KEY) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function setLocalGrades(data) {
    try {
        localStorage.setItem(LOCAL_GRADES_KEY, JSON.stringify(data));
    } catch (e) {
        console.error('Grades save error:', e);
    }
}

function addGrade() {
    var subject = document.getElementById('calc-subject').value.trim();
    var grade = parseInt(document.getElementById('calc-grade').value, 10);
    if (!subject || !grade || grade < 2 || grade > 5) {
        alert('Выберите предмет и оценку от 2 до 5!');
        return;
    }
    var data = getLocalGrades();
    data.push({ subject: subject, grade: grade, date: new Date().toISOString() });
    setLocalGrades(data);
    document.getElementById('calc-subject').value = '';
    document.getElementById('calc-grade').value = '';
    renderCalculator();
}

function renderCalculator() {
    var data = getLocalGrades();
    var container = document.getElementById('calc-results');
    if (!container) return;
    if (!data.length) {
        container.innerHTML = emptyState('Оценок пока нет — добавьте первую! (Оценки хранятся только у вас в браузере)');
        return;
    }
    var subjects = {};
    data.forEach(function(item, index) {
        if (!subjects[item.subject]) subjects[item.subject] = [];
        subjects[item.subject].push({ item: item, index: index });
    });

    container.innerHTML = '';
    Object.keys(subjects).forEach(function(subject) {
        var entries = subjects[subject];
        var sum = 0;
        entries.forEach(function(entry) { sum += Number(entry.item.grade) || 0; });
        var avg = (sum / entries.length).toFixed(2);

        var div = document.createElement('div');
        div.className = 'calc-subject-card';

        var gradesHtml = '<div class="calc-grade-list">';
        entries.forEach(function(entry) {
            var grade = Number(entry.item.grade) || 0;
            gradesHtml += '<span class="calc-grade-wrap">' +
                '<span class="calc-grade calc-grade-' + grade + '">' + esc(grade) + '</span>' +
                '<button class="calc-delete-btn" onclick="deleteGrade(' + entry.index + ')" aria-label="Удалить оценку">✕</button>' +
                '</span>';
        });
        gradesHtml += '</div>';

        div.innerHTML = '<div class="calc-subject-header"><strong>' + esc(subject) + '</strong>' +
            '<span class="calc-average">Средний: ' + esc(avg) + '</span></div>' + gradesHtml;
        container.appendChild(div);
    });
}

function deleteGrade(index) {
    var data = getLocalGrades();
    if (index < 0 || index >= data.length) return;
    data.splice(index, 1);
    setLocalGrades(data);
    renderCalculator();
}

// ===== ИНИЦИАЛИЗАЦИЯ =====
function renderAll() {
    renderAnnouncements();
    renderEvents();
    renderHomework();
    renderPolls();
    renderResources();
    renderAchievements();
    renderCompetitions();
    renderPhotos();
    renderBirthdays();
    renderRatings();
    renderCalculator();
    renderSchedule();
    renderConsole();
    updateAuthButtons();
}

function updateAuthButtons() {
    var loginBtn = document.getElementById('teacher-login-btn');
    var logoutBtn = document.getElementById('teacher-logout-btn');
    if (!loginBtn || !logoutBtn) return;
    if (isAdmin()) {
        loginBtn.style.display = 'none';
        logoutBtn.style.display = 'inline-flex';
        document.body.classList.add('authenticated');
    } else {
        loginBtn.style.display = 'inline-flex';
        logoutBtn.style.display = 'none';
        document.body.classList.remove('authenticated');
    }
}

// ===== ДОСКА ДЛЯ РИСОВАНИЯ =====
var BOARD_STORAGE_KEY = 'class_board_strokes_v2';
var BOARD_SHEETS_KEY = 'board';
var LEGACY_BOARD_KEY = 'class_board_data';
var BOARD_CHANNEL_NAME = 'class_board_sync';
var BOARD_MAX_PAYLOAD = 40000;
var boardTabId = Math.random().toString(36).slice(2);

var boardCanvas = null;
var boardCtx = null;
var boardEventsBound = false;
var boardLoaded = false;
var boardChannel = null;
var boardLastSyncedJson = '';
var boardLastSaveAt = 0;

var boardWidth = 0;
var boardHeight = 0;
var boardDpr = 1;

var boardStrokes = [];
var boardItems = [];
var boardRedo = [];
var boardBaseImage = null;
var boardBaseImg = null;

var boardMode = 'pencil';
var boardColor = '#1e3a5f';
var boardBrushSize = 3;

var currentStroke = null;
var activePointerId = null;
var boardStatusTimer = null;
var pendingBoardItem = null; // { type, x, y, editId } для модалки текст/таблица

function initBoard() {
    boardCanvas = document.getElementById('drawing-canvas');
    if (!boardCanvas) return;
    if (!boardCtx) {
        boardCtx = boardCanvas.getContext('2d');
        boardCanvas.dataset.mode = boardMode;
    }
    if (!boardLoaded) {
        loadBoardData();
        boardLoaded = true;
    }
    if (!boardEventsBound) {
        setupBoardEvents();
        boardEventsBound = true;
    }
    resizeCanvas();
    redrawBoard();
    renderBoardItems();
    updateBoardButtons();
}

function resizeCanvas() {
    if (!boardCanvas || !boardCtx) return;
    var container = boardCanvas.parentElement;
    if (!container) return;
    var rect = container.getBoundingClientRect();
    if (rect.width < 20) return; // доска скрыта

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var width = Math.max(200, Math.floor(container.clientWidth));
    var height = Math.max(340, Math.min(660, Math.round(window.innerHeight * 0.6)));

    if (width === boardWidth && height === boardHeight && dpr === boardDpr) return;

    boardWidth = width;
    boardHeight = height;
    boardDpr = dpr;

    boardCanvas.width = Math.round(width * dpr);
    boardCanvas.height = Math.round(height * dpr);
    boardCanvas.style.width = width + 'px';
    boardCanvas.style.height = height + 'px';

    boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redrawBoard();
}

function normalizeBoardStrokes(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!s || !Array.isArray(s.points) || !s.points.length) continue;
        var pts = [];
        for (var j = 0; j < s.points.length; j++) {
            var p = s.points[j];
            if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
            pts.push({
                x: Math.round(Number(p.x) * 10) / 10,
                y: Math.round(Number(p.y) * 10) / 10
            });
        }
        if (!pts.length) continue;
        var mode = ['pencil', 'eraser', 'line', 'rect', 'circle'].indexOf(s.mode) !== -1 ? s.mode : 'pencil';
        out.push({
            mode: mode,
            color: typeof s.color === 'string' ? s.color : '#1e3a5f',
            size: Math.min(60, Math.max(1, Number(s.size) || 3)),
            points: pts
        });
    }
    return out;
}

function normalizeTableRows(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    var out = [];
    var maxR = Math.min(12, rows.length);
    for (var r = 0; r < maxR; r++) {
        if (!Array.isArray(rows[r])) continue;
        var row = [];
        var maxC = Math.min(8, rows[r].length);
        for (var c = 0; c < maxC; c++) {
            row.push(String(rows[r][c] == null ? '' : rows[r][c]).slice(0, 100));
        }
        if (row.length) out.push(row);
    }
    return out.length ? out : null;
}

function normalizeBoardItems(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < 50; i++) {
        var it = list[i];
        if (!it || typeof it !== 'object') continue;
        var id = typeof it.id === 'string' ? it.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) : '';
        if (!id) continue;
        var x = Math.min(100, Math.max(0, Number(it.x) || 0));
        var y = Math.min(100, Math.max(0, Number(it.y) || 0));
        if (it.type === 'text') {
            var text = String(it.text == null ? '' : it.text).slice(0, 500);
            if (!text.trim()) continue;
            var color = (typeof it.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(it.color)) ? it.color : '#1e3a5f';
            var size = Math.min(72, Math.max(12, Number(it.size) || 24));
            out.push({ id: id, type: 'text', x: x, y: y, text: text, color: color, size: size });
        } else if (it.type === 'table') {
            var rows = normalizeTableRows(it.rows);
            if (!rows) continue;
            out.push({ id: id, type: 'table', x: x, y: y, rows: rows });
        }
    }
    return out;
}

function findBoardItem(id) {
    for (var i = 0; i < boardItems.length; i++) {
        if (boardItems[i].id === id) return boardItems[i];
    }
    return null;
}

function genBoardItemId() {
    return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function boardSyncJson() {
    return JSON.stringify({ strokes: boardStrokes, items: boardItems });
}

function getRemoteBoardData() {
    var raw = sheetsCache[BOARD_SHEETS_KEY];
    if (!raw) return null;
    if (Array.isArray(raw)) return { strokes: normalizeBoardStrokes(raw), items: [] };
    if (raw && Array.isArray(raw.strokes)) {
        return { strokes: normalizeBoardStrokes(raw.strokes), items: normalizeBoardItems(raw.items) };
    }
    return null;
}

function refreshBoardFromSheets() {
    if (!boardLoaded || currentStroke) return;
    if (Date.now() - boardLastSaveAt < 5000) return;
    var remote = getRemoteBoardData();
    if (remote === null) return;
    var remoteJson = JSON.stringify(remote);
    if (remoteJson === boardLastSyncedJson) return;
    boardLastSyncedJson = remoteJson;
    boardStrokes = remote.strokes;
    boardItems = remote.items;
    boardRedo = [];
    redrawBoard();
    renderBoardItems();
    persistBoardLocal();
    updateBoardButtons();
}

function loadBoardData() {
    boardStrokes = [];
    boardItems = [];
    boardRedo = [];
    boardBaseImage = null;
    boardBaseImg = null;

    var remote = getRemoteBoardData();
    if (remote !== null) {
        boardStrokes = remote.strokes;
        boardItems = remote.items;
        boardLastSyncedJson = JSON.stringify(remote);
    }

    try {
        var raw = localStorage.getItem(BOARD_STORAGE_KEY);
        if (raw) {
            var parsed = JSON.parse(raw);
            if (remote === null && parsed && Array.isArray(parsed.strokes)) {
                boardStrokes = normalizeBoardStrokes(parsed.strokes);
                boardItems = normalizeBoardItems(parsed.items);
            }
            if (parsed && typeof parsed.base === 'string' && parsed.base.indexOf('data:image') === 0) {
                boardBaseImage = parsed.base;
            }
        } else {
            // Перенос старого рисунка (dataURL) в новый формат
            var legacy = localStorage.getItem(LEGACY_BOARD_KEY);
            if (legacy && legacy.indexOf('data:image') === 0) {
                boardBaseImage = legacy;
            }
        }
    } catch (e) {
        console.error('Board load error:', e);
    }

    prepareBaseImage();
    renderBoardItems();
    updateBoardButtons();
}

function persistBoardLocal() {
    try {
        localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify({
            strokes: boardStrokes,
            items: boardItems,
            base: boardBaseImage
        }));
        localStorage.removeItem(LEGACY_BOARD_KEY);
    } catch (e) {
        console.error('Board local save error:', e);
    }
}

function prepareBaseImage() {
    boardBaseImg = null;
    if (!boardBaseImage) return;
    var img = new Image();
    img.onload = function() {
        boardBaseImg = img;
        redrawBoard();
    };
    img.onerror = function() {
        boardBaseImg = null;
    };
    img.src = boardBaseImage;
}

function redrawBoard(previewStroke) {
    if (!boardCanvas || !boardCtx) return;
    if (!boardWidth || !boardHeight) return;
    var ctx = boardCtx;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
    ctx.restore();

    if (boardBaseImg && boardBaseImg.complete && boardBaseImg.naturalWidth) {
        ctx.drawImage(boardBaseImg, 0, 0, boardWidth, boardHeight);
    }

    for (var i = 0; i < boardStrokes.length; i++) {
        drawStroke(ctx, boardStrokes[i]);
    }
    if (previewStroke) {
        drawStroke(ctx, previewStroke);
    }
}

function renderBoardItems() {
    var overlay = document.getElementById('board-overlay');
    if (!overlay) return;
    var admin = isAdmin();
    var html = '';
    boardItems.forEach(function(item) {
        if (item.type === 'text') {
            html += '<div class="board-item board-text-item" data-id="' + esc(item.id) + '" style="left:' + item.x + '%;top:' + item.y + '%">' +
                '<div class="board-item-tools">' +
                '<button class="board-item-tool" data-action="edit" title="Редактировать текст" aria-label="Редактировать текст">✏️</button>' +
                (admin ? '<button class="board-item-tool board-item-tool-del" data-action="delete" title="Удалить текст" aria-label="Удалить текст">✕</button>' : '') +
                '</div>' +
                '<span class="board-text-content" style="color:' + esc(item.color) + ';font-size:' + item.size + 'px">' + esc(item.text) + '</span>' +
                '</div>';
        } else if (item.type === 'table') {
            var rowsHtml = '';
            item.rows.forEach(function(row, r) {
                rowsHtml += '<tr>';
                row.forEach(function(cell, c) {
                    rowsHtml += '<td class="board-table-cell" contenteditable="true" data-row="' + r + '" data-col="' + c + '">' + esc(cell) + '</td>';
                });
                rowsHtml += '</tr>';
            });
            html += '<div class="board-item board-table-item" data-id="' + esc(item.id) + '" style="left:' + item.x + '%;top:' + item.y + '%">' +
                '<div class="board-item-tools">' +
                (admin ? '<button class="board-item-tool board-item-tool-del" data-action="delete" title="Удалить таблицу" aria-label="Удалить таблицу">✕</button>' : '') +
                '</div>' +
                '<table class="board-table"><tbody>' + rowsHtml + '</tbody></table>' +
                '</div>';
        }
    });
    overlay.innerHTML = html;
}

function applyStrokeStyle(ctx, stroke) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.size;
    if (stroke.mode === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000000';
        ctx.fillStyle = '#000000';
    } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
    }
}

function drawStroke(ctx, stroke) {
    if (!stroke || !Array.isArray(stroke.points) || !stroke.points.length) return;
    var pts = stroke.points;

    ctx.save();
    applyStrokeStyle(ctx, stroke);

    if (stroke.mode === 'pencil' || stroke.mode === 'eraser') {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        if (pts.length === 1) {
            ctx.lineTo(pts[0].x + 0.01, pts[0].y);
        } else {
            for (var i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
            }
        }
        ctx.stroke();
    } else if (stroke.mode === 'line') {
        if (pts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            ctx.lineTo(pts[1].x, pts[1].y);
            ctx.stroke();
        }
    } else if (stroke.mode === 'rect') {
        if (pts.length >= 2) {
            var x = Math.min(pts[0].x, pts[1].x);
            var y = Math.min(pts[0].y, pts[1].y);
            var w = Math.abs(pts[1].x - pts[0].x);
            var h = Math.abs(pts[1].y - pts[0].y);
            ctx.strokeRect(x, y, w, h);
        }
    } else if (stroke.mode === 'circle') {
        if (pts.length >= 2) {
            var rx = Math.abs(pts[1].x - pts[0].x) / 2;
            var ry = Math.abs(pts[1].y - pts[0].y) / 2;
            if (rx > 0 && ry > 0) {
                var cx = pts[0].x + (pts[1].x - pts[0].x) / 2;
                var cy = pts[0].y + (pts[1].y - pts[0].y) / 2;
                ctx.beginPath();
                ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
    }

    ctx.restore();
}

function drawStrokeSegment(ctx, stroke, from, to) {
    ctx.save();
    applyStrokeStyle(ctx, stroke);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
}

function setupBoardEvents() {
    boardCanvas.addEventListener('pointerdown', onBoardPointerDown);
    boardCanvas.addEventListener('pointermove', onBoardPointerMove);
    boardCanvas.addEventListener('pointerup', onBoardPointerUp);
    boardCanvas.addEventListener('pointercancel', onBoardPointerCancel);
    boardCanvas.addEventListener('contextmenu', function(e) { e.preventDefault(); });

    document.querySelectorAll('.color-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.color-btn').forEach(function(b) { b.classList.remove('active'); });
            btn.classList.add('active');
            boardColor = btn.getAttribute('data-color');
            if (boardMode === 'eraser') setBoardMode('pencil');
        });
    });

    var customColor = document.getElementById('custom-color');
    if (customColor) {
        customColor.addEventListener('input', function(e) {
            document.querySelectorAll('.color-btn').forEach(function(b) { b.classList.remove('active'); });
            boardColor = e.target.value;
            if (boardMode === 'eraser') setBoardMode('pencil');
        });
    }

    var brushSizeInput = document.getElementById('brush-size');
    if (brushSizeInput) {
        brushSizeInput.addEventListener('input', function(e) {
            boardBrushSize = parseInt(e.target.value, 10) || 1;
            document.getElementById('brush-size-label').textContent = boardBrushSize + 'px';
        });
    }

    try {
        if ('BroadcastChannel' in window) {
            boardChannel = new BroadcastChannel(BOARD_CHANNEL_NAME);
            boardChannel.onmessage = function(e) {
                if (e.data && e.data.type === 'board_update' && e.data.source !== boardTabId) {
                    handleExternalBoardUpdate();
                }
            };
        }
    } catch (e) {
        boardChannel = null;
    }

    window.addEventListener('storage', function(e) {
        if (e.key === BOARD_STORAGE_KEY && e.newValue) {
            handleExternalBoardUpdate();
        }
    });

    // Делегирование событий для элементов доски (кнопки инструментов и ячейки таблицы)
    var boardOverlay = document.getElementById('board-overlay');
    if (boardOverlay) {
        boardOverlay.addEventListener('click', function(e) {
            var btn = e.target.closest ? e.target.closest('.board-item-tool') : null;
            if (!btn) return;
            var itemEl = btn.closest('.board-item');
            if (!itemEl) return;
            var id = itemEl.getAttribute('data-id');
            if (!id) return;
            if (btn.getAttribute('data-action') === 'delete') {
                deleteBoardItem(id);
            } else if (btn.getAttribute('data-action') === 'edit') {
                editBoardItem(id);
            }
        });

        boardOverlay.addEventListener('focusout', function(e) {
            var cell = e.target.closest ? e.target.closest('.board-table-cell') : null;
            if (!cell) return;
            var itemEl = cell.closest('.board-item');
            if (!itemEl) return;
            var id = itemEl.getAttribute('data-id');
            var r = parseInt(cell.getAttribute('data-row'), 10);
            var c = parseInt(cell.getAttribute('data-col'), 10);
            if (!id || isNaN(r) || isNaN(c)) return;
            updateTableCell(id, r, c, cell.textContent);
        });

        // Не даём кликам по таблице проходить в режим рисования
        boardOverlay.addEventListener('pointerdown', function(e) {
            if (e.target.closest && e.target.closest('.board-table-item')) {
                e.stopPropagation();
            }
        });
    }

    document.addEventListener('keydown', function(e) {
        var boardSection = document.getElementById('board-draw');
        if (!boardSection || !boardSection.classList.contains('active')) return;
        var tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        var key = (e.key || '').toLowerCase();
        if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) {
            if (!isAdmin()) return;
            e.preventDefault();
            undoBoard();
        } else if ((e.ctrlKey || e.metaKey) && (key === 'y' || (key === 'z' && e.shiftKey))) {
            if (!isAdmin()) return;
            e.preventDefault();
            redoBoard();
        }
    });
}

function handleExternalBoardUpdate() {
    if (currentStroke) return;
    try {
        var raw = localStorage.getItem(BOARD_STORAGE_KEY);
        if (raw) {
            var parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.strokes)) {
                boardStrokes = normalizeBoardStrokes(parsed.strokes);
                boardItems = normalizeBoardItems(parsed.items);
                boardRedo = [];
                boardLastSyncedJson = boardSyncJson();
                redrawBoard();
                renderBoardItems();
                updateBoardButtons();
                return;
            }
        }
    } catch (e) {}
    loadBoardData();
    redrawBoard();
    renderBoardItems();
    updateBoardButtons();
}

function getCanvasPos(e) {
    var rect = boardCanvas.getBoundingClientRect();
    var scaleX = rect.width ? boardWidth / rect.width : 1;
    var scaleY = rect.height ? boardHeight / rect.height : 1;
    return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };
}

function onBoardPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerId !== null) return;
    if (!boardWidth || !boardHeight) return;

    // Режимы «Текст» и «Таблица»: открываем модалку в точке клика
    if (boardMode === 'text' || boardMode === 'table') {
        e.preventDefault();
        var rect = boardCanvas.getBoundingClientRect();
        var px = rect.width ? (e.clientX - rect.left) / rect.width * 100 : 50;
        var py = rect.height ? (e.clientY - rect.top) / rect.height * 100 : 50;
        openBoardItemModal(boardMode, Math.max(6, Math.min(94, px)), Math.max(8, Math.min(92, py)), null);
        return;
    }

    e.preventDefault();
    activePointerId = e.pointerId;
    try { boardCanvas.setPointerCapture(e.pointerId); } catch (err) {}

    var pos = getCanvasPos(e);
    currentStroke = {
        mode: boardMode,
        color: boardColor,
        size: boardBrushSize,
        points: [pos]
    };

    if (boardMode === 'pencil' || boardMode === 'eraser') {
        drawStroke(boardCtx, currentStroke);
    }
}

function onBoardPointerMove(e) {
    if (!currentStroke || e.pointerId !== activePointerId) return;
    if (e.cancelable) e.preventDefault();

    var pos = getCanvasPos(e);
    var stroke = currentStroke;

    if (stroke.mode === 'pencil' || stroke.mode === 'eraser') {
        var prev = stroke.points[stroke.points.length - 1];
        if (Math.abs(pos.x - prev.x) < 0.15 && Math.abs(pos.y - prev.y) < 0.15) return;
        stroke.points.push(pos);
        drawStrokeSegment(boardCtx, stroke, prev, pos);
    } else {
        stroke.points[1] = pos;
        redrawBoard(stroke);
    }
}

function finishBoardStroke(e, cancelled) {
    if (!currentStroke) return;
    var stroke = currentStroke;
    currentStroke = null;

    if (stroke.mode !== 'pencil' && stroke.mode !== 'eraser') {
        if (cancelled) {
            redrawBoard();
            return;
        }
        if (e) {
            stroke.points[1] = getCanvasPos(e);
        }
        if (stroke.points.length < 2) {
            redrawBoard();
            return;
        }
        var dx = stroke.points[1].x - stroke.points[0].x;
        var dy = stroke.points[1].y - stroke.points[0].y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
            redrawBoard();
            return;
        }
    }

    boardStrokes.push(stroke);
    boardRedo = [];
    redrawBoard();
    persistBoardLocal();
    boardLastSaveAt = Date.now();
    boardLastSyncedJson = boardSyncJson();
    sendBoardAddStroke(stroke);
    syncBoard();
    updateBoardButtons();
}

function onBoardPointerUp(e) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    try { boardCanvas.releasePointerCapture(e.pointerId); } catch (err) {}
    finishBoardStroke(e, false);
}

function onBoardPointerCancel(e) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    try { boardCanvas.releasePointerCapture(e.pointerId); } catch (err) {}
    finishBoardStroke(e, true);
}

function setBoardMode(mode) {
    if (['pencil', 'eraser', 'line', 'rect', 'circle', 'text', 'table'].indexOf(mode) === -1) return;
    boardMode = mode;
    document.querySelectorAll('.mode-btn').forEach(function(btn) {
        btn.classList.remove('active');
    });
    var btn = document.getElementById('mode-' + mode);
    if (btn) btn.classList.add('active');
    if (boardCanvas) boardCanvas.dataset.mode = mode;
}

function updateBoardButtons() {
    var undoBtn = document.getElementById('board-undo');
    var redoBtn = document.getElementById('board-redo');
    if (undoBtn) undoBtn.disabled = boardStrokes.length === 0;
    if (redoBtn) redoBtn.disabled = boardRedo.length === 0;
}

// Публичное действие: добавить штрих на общую доску (без входа учителя)
function sendBoardAddStroke(stroke) {
    apiPost('boardAddStroke', { stroke: stroke }).then(function(res) {
        if (res && res.ok) {
            boardLastSaveAt = Date.now();
            showBoardStatus('Сохранено');
        } else {
            showBoardStatus('Не удалось сохранить', true);
        }
    }).catch(function(err) {
        console.error('Board sync error:', err);
        showBoardStatus('Нет связи с сервером', true);
    });
}

// Публичное действие: добавить элемент (текст/таблицу) на общую доску
function sendBoardAddItem(item) {
    apiPost('boardAddItem', { item: item }).then(function(res) {
        if (res && res.ok) {
            boardLastSaveAt = Date.now();
            showBoardStatus('Сохранено');
        } else {
            showBoardStatus('Не удалось сохранить', true);
        }
    }).catch(function(err) {
        console.error('Board item sync error:', err);
        showBoardStatus('Нет связи с сервером', true);
    });
}

// Публичное действие: изменить элемент доски (текст или ячейки таблицы)
function sendBoardUpdateItem(id, patch) {
    apiPost('boardUpdateItem', { id: id, patch: patch }).then(function(res) {
        if (res && res.ok) {
            boardLastSaveAt = Date.now();
            showBoardStatus('Сохранено');
        } else {
            showBoardStatus('Не удалось сохранить', true);
        }
    }).catch(function(err) {
        console.error('Board item update error:', err);
        showBoardStatus('Нет связи с сервером', true);
    });
}

function openBoardItemModal(type, x, y, editId) {
    pendingBoardItem = { type: type, x: x, y: y, editId: editId || null };
    var modal = document.getElementById('board-item-modal');
    var title = document.getElementById('board-item-modal-title');
    var textFields = document.getElementById('board-item-text-fields');
    var tableFields = document.getElementById('board-item-table-fields');
    var submit = document.getElementById('board-item-submit');
    if (!modal || !title || !textFields || !tableFields || !submit) return;

    if (type === 'text') {
        title.textContent = editId ? '✏️ Редактировать текст' : '📝 Добавить текст';
        textFields.style.display = 'block';
        tableFields.style.display = 'none';
        submit.textContent = editId ? 'Сохранить изменения' : 'Добавить на доску';
        var textInput = document.getElementById('board-text-input');
        var colorInput = document.getElementById('board-text-color');
        var sizeInput = document.getElementById('board-text-size');
        if (editId) {
            var item = findBoardItem(editId);
            if (item) {
                textInput.value = item.text;
                colorInput.value = item.color || '#1e3a5f';
                sizeInput.value = item.size || 24;
            }
        } else {
            textInput.value = '';
            colorInput.value = boardColor;
            sizeInput.value = 24;
        }
    } else {
        title.textContent = '📋 Добавить таблицу';
        textFields.style.display = 'none';
        tableFields.style.display = 'block';
        submit.textContent = 'Добавить на доску';
        document.getElementById('board-table-rows').value = 3;
        document.getElementById('board-table-cols').value = 3;
    }
    modal.classList.add('active');
    if (type === 'text') {
        setTimeout(function() {
            var ti = document.getElementById('board-text-input');
            if (ti) ti.focus();
        }, 60);
    }
}

function closeBoardItemModal() {
    var modal = document.getElementById('board-item-modal');
    if (modal) modal.classList.remove('active');
    pendingBoardItem = null;
}

function confirmBoardItem() {
    if (!pendingBoardItem) return;

    if (pendingBoardItem.type === 'text') {
        var textInput = document.getElementById('board-text-input');
        var colorInput = document.getElementById('board-text-color');
        var sizeInput = document.getElementById('board-text-size');
        var text = textInput.value.trim().slice(0, 500);
        if (!text) {
            showBoardStatus('Введите текст', true);
            return;
        }
        var color = colorInput.value;
        var size = Math.min(72, Math.max(12, parseInt(sizeInput.value, 10) || 24));

        if (pendingBoardItem.editId) {
            var item = findBoardItem(pendingBoardItem.editId);
            if (item) {
                item.text = text;
                item.color = color;
                item.size = size;
                renderBoardItems();
                persistBoardLocal();
                boardLastSaveAt = Date.now();
                boardLastSyncedJson = boardSyncJson();
                sendBoardUpdateItem(item.id, { text: text, color: color, size: size });
                syncBoard();
            }
        } else {
            var newItem = {
                id: genBoardItemId(),
                type: 'text',
                x: pendingBoardItem.x,
                y: pendingBoardItem.y,
                text: text,
                color: color,
                size: size
            };
            boardItems.push(newItem);
            renderBoardItems();
            persistBoardLocal();
            boardLastSaveAt = Date.now();
            boardLastSyncedJson = boardSyncJson();
            sendBoardAddItem(newItem);
            syncBoard();
        }
    } else {
        var rows = Math.min(12, Math.max(1, parseInt(document.getElementById('board-table-rows').value, 10) || 3));
        var cols = Math.min(8, Math.max(1, parseInt(document.getElementById('board-table-cols').value, 10) || 3));
        var rowsData = [];
        for (var r = 0; r < rows; r++) {
            var row = [];
            for (var c = 0; c < cols; c++) row.push('');
            rowsData.push(row);
        }
        var tItem = {
            id: genBoardItemId(),
            type: 'table',
            x: pendingBoardItem.x,
            y: pendingBoardItem.y,
            rows: rowsData
        };
        boardItems.push(tItem);
        renderBoardItems();
        persistBoardLocal();
        boardLastSaveAt = Date.now();
        boardLastSyncedJson = boardSyncJson();
        sendBoardAddItem(tItem);
        syncBoard();
    }

    closeBoardItemModal();
    setBoardMode('pencil');
    updateBoardButtons();
}

function editBoardItem(id) {
    var item = findBoardItem(id);
    if (!item || item.type !== 'text') return;
    openBoardItemModal('text', item.x, item.y, id);
}

function deleteBoardItem(id) {
    if (!isAdmin()) return;
    var idx = -1;
    for (var i = 0; i < boardItems.length; i++) {
        if (boardItems[i].id === id) { idx = i; break; }
    }
    if (idx === -1) return;
    boardItems.splice(idx, 1);
    renderBoardItems();
    persistBoardLocal();
    boardLastSaveAt = Date.now();
    boardLastSyncedJson = boardSyncJson();
    saveBoardData('Удалён элемент с доски');
    syncBoard();
    updateBoardButtons();
}

function updateTableCell(id, r, c, text) {
    var item = findBoardItem(id);
    if (!item || item.type !== 'table') return;
    if (!item.rows[r] || item.rows[r][c] === undefined) return;
    var newText = String(text == null ? '' : text).trim().slice(0, 100);
    if (item.rows[r][c] === newText) return;
    item.rows[r][c] = newText;
    persistBoardLocal();
    boardLastSaveAt = Date.now();
    boardLastSyncedJson = boardSyncJson();
    sendBoardUpdateItem(id, { rows: item.rows });
    syncBoard();
}

// Действие учителя: полностью заменить содержимое доски (отмена/повтор)
function saveBoardData(summary) {
    var payload = JSON.stringify({ strokes: boardStrokes, items: boardItems });
    while (payload.length > BOARD_MAX_PAYLOAD && boardStrokes.length > 1) {
        boardStrokes.shift();
        payload = JSON.stringify({ strokes: boardStrokes, items: boardItems });
    }
    while (payload.length > BOARD_MAX_PAYLOAD && boardItems.length > 1) {
        boardItems.shift();
        payload = JSON.stringify({ strokes: boardStrokes, items: boardItems });
    }
    boardLastSaveAt = Date.now();
    boardLastSyncedJson = boardSyncJson();
    persistBoardLocal();
    if (!isAdmin()) return;
    apiPost('boardSet', {
        token: getAdminToken(),
        strokes: boardStrokes,
        items: boardItems,
        summary: summary || 'Изменение доски'
    }).then(function(res) {
        if (res && !res.ok) {
            handleApiError(res);
        } else {
            showBoardStatus('Сохранено');
        }
    }).catch(function(err) {
        console.error('Board save error:', err);
        showBoardStatus('Нет связи с сервером', true);
    });
}

function showBoardStatus(text, isError) {
    var el = document.getElementById('board-status');
    if (!el) return;
    el.textContent = text;
    el.style.color = isError ? 'var(--danger)' : 'var(--success)';
    el.classList.add('show');
    clearTimeout(boardStatusTimer);
    boardStatusTimer = setTimeout(function() {
        el.classList.remove('show');
    }, 1800);
}

function syncBoard() {
    try {
        if (boardChannel) {
            boardChannel.postMessage({ type: 'board_update', source: boardTabId });
        }
    } catch (e) {}
}

function undoBoard() {
    if (!isAdmin()) return;
    if (!boardStrokes.length) return;
    boardRedo.push(boardStrokes.pop());
    redrawBoard();
    saveBoardData('Отменено последнее действие на доске');
    syncBoard();
    updateBoardButtons();
}

function redoBoard() {
    if (!isAdmin()) return;
    if (!boardRedo.length) return;
    boardStrokes.push(boardRedo.pop());
    redrawBoard();
    saveBoardData('Повтор действия на доске');
    syncBoard();
    updateBoardButtons();
}

function clearBoard() {
    if (!isAdmin()) return;
    if (!boardStrokes.length && !boardItems.length && !boardBaseImage) return;
    if (!confirm('Очистить доску? Отменить это действие будет нельзя.')) return;
    boardStrokes = [];
    boardItems = [];
    boardRedo = [];
    boardBaseImage = null;
    boardBaseImg = null;
    redrawBoard();
    renderBoardItems();
    persistBoardLocal();
    boardLastSaveAt = Date.now();
    boardLastSyncedJson = boardSyncJson();
    sheetsCache[BOARD_SHEETS_KEY] = { strokes: [], items: [] };
    apiPost('boardClear', { token: getAdminToken() }).then(function(res) {
        if (res && !res.ok) {
            handleApiError(res);
        } else {
            showBoardStatus('Доска очищена');
        }
    }).catch(function(err) {
        console.error('Board clear error:', err);
        showBoardStatus('Нет связи с сервером', true);
    });
    syncBoard();
    updateBoardButtons();
}

window.addEventListener('resize', function() {
    resizeCanvas();
});

// Публичная синхронизация доски между всеми посетителями
setInterval(function() {
    var boardSection = document.getElementById('board-draw');
    if (!boardSection || !boardSection.classList.contains('active')) return;
    if (document.hidden) return;
    sheetsFetchAll().then(function() {
        refreshBoardFromSheets();
    });
}, 8000);

document.addEventListener('visibilitychange', function() {
    if (document.hidden) return;
    var boardSection = document.getElementById('board-draw');
    if (boardSection && boardSection.classList.contains('active')) {
        sheetsFetchAll().then(function() { refreshBoardFromSheets(); });
    }
});

// ===== КОНСОЛЬ РАЗРАБОТЧИКА =====
var CONSOLE_SECTIONS = [
    { key: 'announcements', label: '📢 Объявления', section: 'board' },
    { key: 'events', label: '📅 Календарь', section: 'calendar' },
    { key: 'homework', label: '📚 Домашнее задание', section: 'homework' },
    { key: 'polls', label: '📊 Опросы', section: 'polls' },
    { key: 'resources', label: '📖 Библиотека', section: 'library' },
    { key: 'achievements', label: '🏆 Достижения', section: 'achievements' },
    { key: 'competitions', label: '🎯 Конкурсы', section: 'achievements' },
    { key: 'photos', label: '📸 Фото', section: 'photos' },
    { key: 'schedule', label: '📅 Расписание', section: 'schedule' },
    { key: 'birthdays', label: '🎂 Именинники', section: 'birthday' },
    { key: 'ratings', label: '📈 Рейтинг', section: 'rating' },
    { key: 'board', label: '🎨 Доска', section: 'board-draw' }
];

var CONSOLE_ACTION_LABELS = {
    login: '🔑 Вход на сайт',
    login_failed: '⛔ Неудачная попытка входа',
    logout: '🚪 Выход',
    update: '✏️ Изменение раздела',
    board_draw: '🎨 Рисование на доске',
    board_update: '🖌 Изменение доски (отмена/повтор)',
    board_clear: '🧹 Очистка доски',
    board_text: '📝 Текст на доске',
    board_table: '📋 Таблица на доске',
    board_item_edit: '✏️ Изменение элемента доски',
    poll_vote: '📊 Голосование',
    password_change: '🔐 Смена пароля'
};

function renderConsole() {
    var lock = document.getElementById('console-lock');
    var app = document.getElementById('console-app');
    if (!lock || !app) return;
    if (isDeveloper()) {
        lock.style.display = 'none';
        app.style.display = 'block';
        renderConsoleData();
        var section = document.getElementById('console');
        if (section && section.classList.contains('active')) {
            loadConsoleLog();
        }
    } else {
        lock.style.display = '';
        app.style.display = 'none';
    }
}

function consoleTab(tab) {
    document.querySelectorAll('.console-tab').forEach(function(btn) {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });
    ['log', 'data', 'security'].forEach(function(name) {
        var el = document.getElementById('console-tab-' + name);
        if (el) el.style.display = (name === tab) ? 'block' : 'none';
    });
    if (tab === 'log') loadConsoleLog();
    if (tab === 'data') renderConsoleData();
}

function consoleLogin() {
    var input = document.getElementById('console-password');
    var errEl = document.getElementById('console-login-error');
    var pass = input.value;
    errEl.style.display = 'none';
    if (!pass) {
        errEl.textContent = 'Введите пароль!';
        errEl.style.display = 'block';
        return;
    }
    loginWithPassword(pass, 'developer').then(function() {
        input.value = '';
        renderConsole();
        loadConsoleLog();
    }).catch(function(err) {
        errEl.textContent = (err && err.code === 'wrong_password')
            ? 'Неверный пароль разработчика!'
            : 'Не удалось войти. Проверьте соединение.';
        errEl.style.display = 'block';
    });
}

function toggleConsolePassword() {
    var input = document.getElementById('console-password');
    var btn = input.parentElement.querySelector('.toggle-password');
    if (input.type === 'password') {
        input.type = 'text';
        if (btn) btn.textContent = '✕';
    } else {
        input.type = 'password';
        if (btn) btn.textContent = '👁';
    }
}

function loadConsoleLog() {
    if (!isDeveloper()) return;
    apiPost('log', { token: getDeveloperToken() }).then(function(res) {
        if (!res || !res.ok) {
            if (res && (res.error === 'auth' || res.error === 'forbidden')) handleApiError(res);
            return;
        }
        renderConsoleLog(res.entries || []);
        var upd = document.getElementById('console-log-updated');
        if (upd) upd.textContent = 'обновлено в ' + new Date().toLocaleTimeString('ru-RU');
    }).catch(function(err) {
        console.error('Console log error:', err);
    });
}

function formatLogTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || '');
    return d.toLocaleString('ru-RU', {
        day: '2-digit', month: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
}

function renderConsoleLog(entries) {
    var container = document.getElementById('console-log-list');
    if (!container) return;
    if (!entries.length) {
        container.innerHTML = '<div class="console-log-empty">Пока нет записей. Здесь появятся все изменения на сайте.</div>';
        return;
    }
    var html = '';
    entries.forEach(function(entry) {
        var actionLabel = CONSOLE_ACTION_LABELS[entry.action] || ('Действие: ' + esc(entry.action));
        var actorBadge;
        if (entry.actor === 'developer') {
            actorBadge = '<span class="console-badge console-badge-developer">Разработчик</span>';
        } else if (entry.actor === 'teacher') {
            actorBadge = '<span class="console-badge console-badge-teacher">Учитель</span>';
        } else if (entry.actor === 'guest') {
            actorBadge = '<span class="console-badge console-badge-guest">Посетитель</span>';
        } else {
            actorBadge = '<span class="console-badge console-badge-unknown">Неизвестно</span>';
        }
        html += '<div class="console-log-item">' +
            '<div class="console-log-main">' +
            '<span class="console-log-action">' + actionLabel + '</span>' +
            actorBadge +
            '</div>' +
            '<div class="console-log-summary">' + (esc(entry.summary) || '—') + '</div>' +
            '<div class="console-log-meta">' + esc(formatLogTime(entry.time)) +
            (entry.key ? ' · ' + esc(SECTION_LABELS[entry.key] || entry.key) : '') +
            '</div>' +
            '</div>';
    });
    container.innerHTML = html;
}

function renderConsoleData() {
    var container = document.getElementById('console-data-list');
    if (!container) return;
    var html = '';
    CONSOLE_SECTIONS.forEach(function(item) {
        var countText;
        if (item.key === 'board') {
            var boardData = sheetsCache['board'];
            var strokeCount = (boardData && Array.isArray(boardData.strokes)) ? boardData.strokes.length : 0;
            var itemCount = (boardData && Array.isArray(boardData.items)) ? boardData.items.length : 0;
            countText = strokeCount + ' штрихов, ' + itemCount + ' элементов';
        } else {
            countText = getData(item.key).length + ' записей';
        }
        html += '<div class="console-data-row">' +
            '<div class="console-data-info"><strong>' + item.label + '</strong>' +
            '<span class="console-muted">' + countText + '</span></div>' +
            '<div class="console-data-actions">' +
            '<button class="btn-secondary" onclick="navigateTo(\'' + item.section + '\')">Открыть</button>' +
            '<button class="delete-btn" onclick="consoleClearSection(\'' + item.key + '\')">Очистить</button>' +
            '</div>' +
            '</div>';
    });
    container.innerHTML = html;
}

function consoleClearSection(key) {
    if (!isDeveloper()) return;
    var label = SECTION_LABELS[key] || key;
    if (!confirm('Очистить раздел «' + label + '»? Это действие нельзя отменить.')) return;

    if (key === 'board') {
        boardStrokes = [];
        boardItems = [];
        boardRedo = [];
        boardBaseImage = null;
        boardBaseImg = null;
        redrawBoard();
        renderBoardItems();
        persistBoardLocal();
        boardLastSaveAt = Date.now();
        boardLastSyncedJson = boardSyncJson();
        sheetsCache['board'] = { strokes: [], items: [] };
        apiPost('boardClear', { token: getDeveloperToken() }).then(function(res) {
            if (res && !res.ok) handleApiError(res);
        }).catch(function() {});
        syncBoard();
        updateBoardButtons();
        renderConsoleData();
        loadConsoleLog();
        return;
    }

    setData(key, [], 'Очищен раздел «' + label + '»');
    renderAll();
    loadConsoleLog();
}

function changeConsolePassword(target) {
    target = target === 'teacher' ? 'teacher' : 'developer';
    var isDev = target === 'developer';
    var oldInput = isDev ? document.getElementById('dev-old-password') : null;
    var newInput = document.getElementById(isDev ? 'dev-new-password' : 'teacher-new-password');
    var newInput2 = document.getElementById(isDev ? 'dev-new-password-2' : 'teacher-new-password-2');
    var msg = document.getElementById(isDev ? 'dev-password-msg' : 'teacher-password-msg');
    if (!newInput || !newInput2 || !msg) return;

    function show(text, ok) {
        msg.textContent = text;
        msg.style.display = 'block';
        msg.className = 'console-msg ' + (ok ? 'ok' : 'err');
    }

    var oldP = oldInput ? oldInput.value : '';
    var newP = newInput.value;
    var newP2 = newInput2.value;

    if (isDev && !oldP) {
        show('Введите текущий пароль разработчика', false);
        return;
    }
    if (!newP) {
        show('Введите новый пароль', false);
        return;
    }
    if (newP.length < 6) {
        show('Новый пароль должен быть не короче 6 символов', false);
        return;
    }
    if (newP !== newP2) {
        show('Пароли не совпадают', false);
        return;
    }

    apiPost('changePassword', {
        token: getDeveloperToken(),
        target: target,
        oldPassword: oldP,
        newPassword: newP
    }).then(function(res) {
        if (res && res.ok) {
            if (res.token) localStorage.setItem(DEVELOPER_TOKEN_KEY, res.token);
            if (oldInput) oldInput.value = '';
            newInput.value = '';
            newInput2.value = '';
            show(isDev ? 'Пароль разработчика изменён' : 'Пароль учителя изменён', true);
            loadConsoleLog();
        } else if (res && res.error === 'wrong_password') {
            show('Неверный текущий пароль разработчика', false);
        } else if (res && (res.error === 'auth' || res.error === 'forbidden')) {
            handleApiError(res);
        } else {
            show('Не удалось сменить пароль', false);
        }
    }).catch(function() {
        show('Нет связи с сервером', false);
    });
}

// Автообновление журнала, пока открыта консоль
setInterval(function() {
    var section = document.getElementById('console');
    if (!section || !section.classList.contains('active')) return;
    if (document.hidden || !isDeveloper()) return;
    loadConsoleLog();
}, 5000);

// ===== СНЕГОПАД =====
function initSnow() {
    var container = document.getElementById('snow');
    if (!container) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var count = window.innerWidth < 600 ? 18 : 38;
    var symbols = ['❄', '❅', '❆', '•'];
    for (var i = 0; i < count; i++) {
        var flake = document.createElement('span');
        flake.className = 'snowflake';
        flake.textContent = symbols[Math.floor(Math.random() * symbols.length)];
        flake.style.left = (Math.random() * 100).toFixed(1) + 'vw';
        flake.style.fontSize = (8 + Math.random() * 14).toFixed(0) + 'px';
        flake.style.animationDuration = (8 + Math.random() * 14).toFixed(1) + 's';
        flake.style.animationDelay = (-Math.random() * 22).toFixed(1) + 's';
        flake.style.setProperty('--drift', (Math.random() * 140 - 70).toFixed(0) + 'px');
        flake.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
        container.appendChild(flake);
    }
}

// ===== НОВЫЙ ГОД =====
function updateNewYearCountdown() {
    var el = document.getElementById('ny-countdown');
    if (!el) return;
    var now = new Date();
    var nextYear = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
    var isNewYearToday = now.getMonth() === 0 && now.getDate() === 1;
    var diff = Math.max(0, nextYear.getTime() - now.getTime());

    if (isNewYearToday && now.getHours() < 24) {
        // 1 января — празднуем
        setCountdownValue('ny-days', 0);
        setCountdownValue('ny-hours', 0);
        setCountdownValue('ny-minutes', 0);
        setCountdownValue('ny-seconds', 0);
        return;
    }

    var days = Math.floor(diff / 86400000);
    var hours = Math.floor((diff % 86400000) / 3600000);
    var minutes = Math.floor((diff % 3600000) / 60000);
    var seconds = Math.floor((diff % 60000) / 1000);

    setCountdownValue('ny-days', days);
    setCountdownValue('ny-hours', hours);
    setCountdownValue('ny-minutes', minutes);
    setCountdownValue('ny-seconds', seconds);
}

function setCountdownValue(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
}

function showNewYearWish() {
    var wishes = [
        'Пусть Новый год принесёт только пятёрки и отличное настроение!',
        'Желаем крепкого здоровья, верных друзей и исполнения самых смелых желаний!',
        'Пусть каждый день нового года будет ярче снежинки и теплее любимого пледа!',
        'Успехов в учёбе, побед в конкурсах и незабываемых зимних каникул!',
        'Пусть сбудутся все мечты, а неудачи останутся в старом году!',
        'Мира, добра, улыбок и волшебного настроения на весь год вперёд!',
        'Пусть в новом году будет больше поводов для гордости и радости!',
        'Счастья, удачи и снежного настроения всей нашей дружной компанией!'
    ];
    var el = document.getElementById('ny-wish');
    if (!el) return;
    var lastIndex = parseInt(el.getAttribute('data-last'), 10);
    var index = Math.floor(Math.random() * wishes.length);
    if (wishes.length > 1 && index === lastIndex) {
        index = (index + 1) % wishes.length;
    }
    el.setAttribute('data-last', index);
    el.textContent = wishes[index];
}

// ===== НОВЫЙ ГОД: ЁЛКА, ЖЕЛАНИЕ, ВИКТОРИНА, ХЛОПУШКА =====
var NY_TREE_KEY = 'ny_tree_ornaments';
var NY_WISH_KEY = 'ny_saved_wish';
var NY_ORNAMENTS = ['🔴', '🟡', '🔵', '🟢', '⭐', '🎁', '❄️', '🍬', '🔔', '✨'];
var NY_TREE_MAX = 18;

function getTreeOrnaments() {
    try {
        var parsed = JSON.parse(localStorage.getItem(NY_TREE_KEY) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function renderTreeOrnaments() {
    var box = document.getElementById('ny-tree-ornaments');
    var countEl = document.getElementById('ny-tree-count');
    if (!box) return;
    var ornaments = getTreeOrnaments();
    var html = '';
    ornaments.forEach(function(o) {
        html += '<span class="ny-ornament" style="left:' + Number(o.x) + '%;top:' + Number(o.y) + '%">' + esc(o.emoji) + '</span>';
    });
    box.innerHTML = html;
    if (countEl) countEl.textContent = 'Игрушек: ' + ornaments.length + ' / ' + NY_TREE_MAX;
}

function decorateTree(event) {
    var tree = document.getElementById('ny-tree');
    if (!tree) return;
    var ornaments = getTreeOrnaments();
    if (ornaments.length >= NY_TREE_MAX) return;
    var rect = tree.getBoundingClientRect();
    var x, y;
    if (event && typeof event.clientX === 'number' && (event.clientX || event.clientY)) {
        x = (event.clientX - rect.left) / rect.width * 100;
        y = (event.clientY - rect.top) / rect.height * 100;
    } else {
        x = 25 + Math.random() * 50;
        y = 30 + Math.random() * 55;
    }
    x = Math.min(88, Math.max(12, x));
    y = Math.min(86, Math.max(18, y));
    ornaments.push({
        x: Math.round(x),
        y: Math.round(y),
        emoji: NY_ORNAMENTS[Math.floor(Math.random() * NY_ORNAMENTS.length)]
    });
    try { localStorage.setItem(NY_TREE_KEY, JSON.stringify(ornaments)); } catch (e) {}
    renderTreeOrnaments();
}

function resetTree() {
    try { localStorage.removeItem(NY_TREE_KEY); } catch (e) {}
    renderTreeOrnaments();
}

function saveNewYearWish() {
    var input = document.getElementById('ny-wish-input');
    var saved = document.getElementById('ny-wish-saved');
    if (!input || !saved) return;
    var text = input.value.trim();
    if (!text) {
        saved.textContent = 'Сначала напишите желание ✍️';
        saved.className = 'ny-wish-saved err';
        return;
    }
    try { localStorage.setItem(NY_WISH_KEY, text); } catch (e) {}
    saved.textContent = '✨ Желание сохранено: «' + text + '»';
    saved.className = 'ny-wish-saved ok';
    fireCracker();
}

function clearNewYearWish() {
    var input = document.getElementById('ny-wish-input');
    var saved = document.getElementById('ny-wish-saved');
    try { localStorage.removeItem(NY_WISH_KEY); } catch (e) {}
    if (input) input.value = '';
    if (saved) {
        saved.textContent = 'Желание удалено';
        saved.className = 'ny-wish-saved';
    }
}

function loadNewYearWish() {
    var input = document.getElementById('ny-wish-input');
    var saved = document.getElementById('ny-wish-saved');
    var text = '';
    try { text = localStorage.getItem(NY_WISH_KEY) || ''; } catch (e) {}
    if (input && text) input.value = text;
    if (saved && text) {
        saved.textContent = '✨ Ваше желание: «' + text + '»';
        saved.className = 'ny-wish-saved ok';
    }
}

var NY_QUIZ = [
    { q: 'Какого числа празднуют Новый год в России?', options: ['31 декабря', '1 января', '7 января'], correct: 1 },
    { q: 'Кто главный Дед Мороз в России?', options: ['Санта-Клаус', 'Дед Мороз', 'Йоулупукки'], correct: 1 },
    { q: 'Как зовут внучку Деда Мороза?', options: ['Снегурочка', 'Василиса', 'Марья'], correct: 0 },
    { q: 'Откуда пришла традиция наряжать ёлку на Новый год?', options: ['Из Германии', 'Из Египта', 'Из Китая'], correct: 0 },
    { q: 'Что принято загадывать под бой курантов?', options: ['Оценку', 'Желание', 'Домашнее задание'], correct: 1 }
];

var nyQuizIndex = 0;
var nyQuizScore = 0;
var nyQuizAnswered = false;

function startNewYearQuiz() {
    nyQuizIndex = 0;
    nyQuizScore = 0;
    nyQuizAnswered = false;
    renderQuizQuestion();
}

function renderQuizQuestion() {
    var progress = document.getElementById('ny-quiz-progress');
    var questionEl = document.getElementById('ny-quiz-question');
    var optionsEl = document.getElementById('ny-quiz-options');
    var resultEl = document.getElementById('ny-quiz-result');
    var nextBtn = document.getElementById('ny-quiz-next');
    if (!questionEl || !optionsEl) return;

    var item = NY_QUIZ[nyQuizIndex];
    nyQuizAnswered = false;
    if (progress) progress.textContent = 'Вопрос ' + (nyQuizIndex + 1) + ' из ' + NY_QUIZ.length + ' · Баллы: ' + nyQuizScore;
    questionEl.textContent = item.q;
    if (resultEl) { resultEl.textContent = ''; resultEl.className = 'ny-quiz-result'; }
    if (nextBtn) nextBtn.style.display = 'none';

    optionsEl.innerHTML = '';
    item.options.forEach(function(option, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ny-quiz-option';
        btn.textContent = option;
        btn.onclick = function() { answerQuiz(idx, btn); };
        optionsEl.appendChild(btn);
    });
}

function answerQuiz(idx, btn) {
    if (nyQuizAnswered) return;
    nyQuizAnswered = true;
    var item = NY_QUIZ[nyQuizIndex];
    var optionsEl = document.getElementById('ny-quiz-options');
    var resultEl = document.getElementById('ny-quiz-result');
    var nextBtn = document.getElementById('ny-quiz-next');
    var buttons = optionsEl.querySelectorAll('.ny-quiz-option');

    buttons.forEach(function(b, i) {
        b.disabled = true;
        if (i === item.correct) b.classList.add('correct');
        if (i === idx && idx !== item.correct) b.classList.add('wrong');
    });

    if (idx === item.correct) {
        nyQuizScore++;
        if (resultEl) {
            resultEl.textContent = '✅ Верно!';
            resultEl.className = 'ny-quiz-result ok';
        }
    } else if (resultEl) {
        resultEl.textContent = '❌ Неверно. Правильный ответ: ' + item.options[item.correct];
        resultEl.className = 'ny-quiz-result err';
    }

    if (nextBtn) {
        nextBtn.style.display = 'inline-flex';
        nextBtn.textContent = (nyQuizIndex + 1 < NY_QUIZ.length) ? 'Следующий вопрос →' : 'Показать результат 🎉';
    }
}

function nextQuizQuestion() {
    if (nyQuizIndex + 1 < NY_QUIZ.length) {
        nyQuizIndex++;
        renderQuizQuestion();
        return;
    }
    var progress = document.getElementById('ny-quiz-progress');
    var questionEl = document.getElementById('ny-quiz-question');
    var optionsEl = document.getElementById('ny-quiz-options');
    var resultEl = document.getElementById('ny-quiz-result');
    var nextBtn = document.getElementById('ny-quiz-next');

    var message;
    if (nyQuizScore === NY_QUIZ.length) {
        message = '🏆 Идеально! Вы настоящий знаток Нового года!';
    } else if (nyQuizScore >= Math.ceil(NY_QUIZ.length / 2)) {
        message = '🎉 Отличный результат: ' + nyQuizScore + ' из ' + NY_QUIZ.length + '!';
    } else {
        message = '❄️ Вы набрали ' + nyQuizScore + ' из ' + NY_QUIZ.length + '. Попробуйте ещё раз!';
    }
    if (progress) progress.textContent = 'Викторина завершена';
    if (questionEl) questionEl.textContent = message;
    if (optionsEl) optionsEl.innerHTML = '';
    if (resultEl) { resultEl.textContent = ''; resultEl.className = 'ny-quiz-result'; }
    if (nextBtn) {
        nextBtn.textContent = '🔄 Пройти заново';
        nextBtn.style.display = 'inline-flex';
        nextBtn.onclick = function() {
            nextBtn.onclick = nextQuizQuestion;
            startNewYearQuiz();
        };
    }
    fireCracker();
}

function fireCracker() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var colors = ['#ef476f', '#ffd166', '#06d6a0', '#4361ee', '#ff6b35', '#ffffff', '#f5c542'];
    var count = 36;
    for (var i = 0; i < count; i++) {
        var piece = document.createElement('span');
        piece.className = 'ny-confetti';
        piece.style.left = (Math.random() * 100) + 'vw';
        piece.style.background = colors[Math.floor(Math.random() * colors.length)];
        piece.style.animationDelay = (Math.random() * 0.25) + 's';
        piece.style.animationDuration = (1.6 + Math.random() * 1.2) + 's';
        piece.style.setProperty('--cx', (Math.random() * 240 - 120).toFixed(0) + 'px');
        piece.style.setProperty('--cr', (Math.random() * 720 - 360).toFixed(0) + 'deg');
        document.body.appendChild(piece);
        (function(el) {
            setTimeout(function() {
                if (el.parentElement) el.parentElement.removeChild(el);
            }, 3200);
        })(piece);
    }
}

renderTreeOrnaments();
loadNewYearWish();
startNewYearQuiz();

updateNewYearCountdown();
setInterval(updateNewYearCountdown, 1000);

// ===== ЗАПУСК =====
localStorage.removeItem('teacherAuth'); // очистка старого локального флага входа
localStorage.removeItem('devConsoleToken'); // старый токен прежней версии
loadAllData();
initBoard();
initSnow();
