/* MyLampa skin 0.5.4 — optional theme and editable native-menu shortcuts. */
(function (global) {
    'use strict';
    var VERSION = '0.5.4';
    var COMPONENT = 'mylampa_skin';
    var BUTTONS_KEY = 'mylampa_skin_top_buttons_v1';
    var PREFIX = 'mylampa_skin_';
    var DEFAULT_BUTTONS = [
        { id: 'home', type: 'menu', key: 'action:main', label: '' },
        { id: 'movies', type: 'menu', key: 'action:movie', label: '' },
        { id: 'series', type: 'menu', key: 'action:tv', label: '' },
        { id: 'favorites', type: 'menu', key: 'action:favorite', label: '' }
    ];
    function copy(value) { return JSON.parse(JSON.stringify(value)); }
    function cleanText(value, limit) {
        return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, limit || 100) : '';
    }
    function safeLink(value) {
        value = cleanText(value, 2048);
        if (!/^https?:\/\//i.test(value)) return '';
        try {
            var url = new URL(value);
            return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
        } catch (e) { return ''; }
    }
    function normalizeButtons(value) {
        if (!Array.isArray(value)) return copy(DEFAULT_BUTTONS);
        var seen = {};
        var result = [];
        value.forEach(function (item, index) {
            if (!item || typeof item !== 'object') return;
            var type = item.type === 'link' ? 'link' : 'menu';
            var key = cleanText(item.key, 500);
            var url = type === 'link' ? safeLink(item.url) : '';
            if (type === 'menu' && !key || type === 'link' && !url) return;
            var id = cleanText(item.id, 120) || 'button-' + index;
            while (seen[id]) id += '-copy';
            seen[id] = true;
            result.push({ id: id, type: type, key: key, label: cleanText(item.label), url: url, icon: cleanText(item.icon, 500) });
        });
        return result;
    }
    function editButtons(value, operation, id, data) {
        var result = normalizeButtons(value);
        var index = -1;
        result.forEach(function (entry, i) { if (entry.id === id) index = i; });
        if (operation === 'add') result.push(data);
        if (index >= 0 && operation === 'remove') result.splice(index, 1);
        if (index >= 0 && operation === 'update') {
            Object.keys(data || {}).forEach(function (key) { if (key !== 'id') result[index][key] = data[key]; });
        }
        if (index >= 0 && operation === 'move') {
            var destination = Math.max(0, Math.min(result.length - 1, index + Number(data)));
            result.splice(destination, 0, result.splice(index, 1)[0]);
        }
        return normalizeButtons(result);
    }
    function fingerprint(value) {
        var hash = 2166136261;
        for (var i = 0; i < value.length; i++) hash = ((hash ^ value.charCodeAt(i)) * 16777619) >>> 0;
        return hash.toString(36);
    }

    function featuredQuery(source, type) {
        var media = type === 'movie' || type === 'tv' ? type : 'all';
        return source === 'tmdb' ? 'trending/' + media + '/week' : '?sort=top' + (media !== 'all' ? '&cat=' + media : '');
    }
    function isSeries(card) { return !!(card.original_name || card.first_air_date || card.number_of_seasons || card.media_type === 'tv'); }
    function resumeState(card, lastMap, hash, view, watched, timeline, hashCache) {
        var series = isSeries(card);
        var names = [card.original_title, card.original_name, card.title, card.name].filter(function (name, index, all) { return name && all.indexOf(name) === index; });
        var saved = names.map(function (name) { return (lastMap || {})[hash(name)]; }).filter(function (last) { return last && Number(last.episode) > 0 && isFinite(Number(last.episode)); });
        var state = { series: series, season: 0, episode: 0, name: '', hash: '', percent: 0, time: 0, duration: 0, updated: 0 };
        var hasTimeline = timeline && typeof timeline === 'object';
        var best = null;
        function consider(key, season, episode, name, road) {
            road = road || (hasTimeline ? timeline[key] : view(key)) || {};
            if (typeof road === 'number') road = { percent: road };
            var updated = Number(road.updated) || 0;
            var progress = Number(road.percent) > 0 || Number(road.time) > 0;
            var priorProgress = best && (Number(best.percent) > 0 || Number(best.time) > 0);
            var prefer = !best || series && progress && !priorProgress;
            if (best && (!series || progress === priorProgress)) prefer = updated > best.updated || updated === best.updated && (progress && !priorProgress || progress === priorProgress && (season > best.season || season === best.season && episode > best.episode));
            if (prefer) {
                if (!name && best && season === best.season && episode === best.episode) name = best.name;
                best = { hash: key, season: season, episode: episode, name: name || '', percent: road.percent, time: road.time, duration: road.duration, updated: updated };
            }
        }
        function computeHash(season, episode, name) { return hash([season, season > 10 ? ':' : '', episode, name].join('')); }
        // Probing a series takes hundreds of hashes; they depend only on the name and numbers, so keep them.
        function episodeHash(season, episode, name) {
            if (!hashCache) return computeHash(season, episode, name);
            var seasons = hashCache[name] || (hashCache[name] = Object.create(null));
            var episodes = seasons[season] || (seasons[season] = Object.create(null));
            return episodes[episode] || (episodes[episode] = computeHash(season, episode, name));
        }
        if (!series) {
            names.forEach(function (name) { consider(hash(name), 0, 0, ''); });
        } else {
            var counts = {}, lastEpisodes = {}, maxSeason = Math.max(1, Math.min(100, Math.floor(Number(card.number_of_seasons) || 1)));
            saved.forEach(function (last) {
                var season = isFinite(Number(last.season)) && Number(last.season) >= 0 ? Math.floor(Number(last.season)) : 1;
                var episode = Math.floor(Number(last.episode));
                lastEpisodes[season] = Math.max(lastEpisodes[season] || 0, episode);
                maxSeason = Math.max(maxSeason, Math.min(100, season + 1));
                names.forEach(function (name) { consider(episodeHash(season, episode, name), season, episode, cleanText(last.episode_name || last.name)); });
            });
            (Array.isArray(card.seasons) ? card.seasons : []).forEach(function (season) {
                var number = Number(season.season_number);
                if (!isFinite(number) || number < 0) return;
                counts[number] = Number(season.episode_count) || (Array.isArray(season.episodes) ? season.episodes.length : 0);
                maxSeason = Math.max(maxSeason, Math.min(100, number));
            });
            // A provider's last-opened pointer can lag behind autoplay or synced timecodes.
            // Match only existing progress in the active profile; probing must not create marks.
            if (hasTimeline) {
                for (var season = 1; season <= maxSeason; season++) if (!(season in counts)) counts[season] = 0;
                Object.keys(lastEpisodes).forEach(function (season) { if (!(season in counts)) counts[season] = 0; });
                Object.keys(counts).forEach(function (number) {
                    var season = Number(number);
                    var fallback = season === 1 && !(Number(card.number_of_seasons) > 1) ? Number(card.number_of_episodes) || 100 : 100;
                    var limit = Math.min(2000, Math.max(counts[number] || fallback, (lastEpisodes[number] || 0) + 1));
                    for (var episode = 1; episode <= limit; episode++) names.forEach(function (name) {
                        var key = episodeHash(season, episode, name);
                        if (!Object.prototype.hasOwnProperty.call(timeline, key)) return;
                        var road = typeof timeline[key] === 'number' ? { percent: timeline[key] } : timeline[key];
                        if (road && (Number(road.percent) > 0 || Number(road.time) > 0)) consider(key, season, episode, '', road);
                    });
                });
            }
            if (watched && !hasTimeline) {
                var list = watched(card, true);
                if (Array.isArray(list)) list.forEach(function (item) {
                    if (item && item.view && Number(item.ep) > 0 && (Number(item.view.percent) > 0 || Number(item.view.time) > 0)) consider(item.view.hash || episodeHash(1, item.ep, names[0]), 1, Number(item.ep), '', item.view);
                });
            }
        }
        if (best) {
            state.season = best.season;
            state.episode = best.episode;
            state.name = best.name;
            state.hash = best.hash || '';
            state.time = Math.max(0, Number(best.time) || 0);
            state.duration = Math.max(0, Number(best.duration) || 0);
            state.percent = Math.max(0, Math.min(100, Number(best.percent) || (state.duration ? state.time / state.duration * 100 : 0)));
            state.updated = Number(best.updated) || 0;
        }
        return state;
    }
    function minuteLabel(seconds) {
        var minutes = Math.max(0, Math.floor(Number(seconds) / 60) || 0);
        return minutes >= 60 ? Math.floor(minutes / 60) + ' год ' + minutes % 60 + ' хв' : minutes + ' хв';
    }


    function cardIdentity(card) {
        if (!card || !card.id) return '';
        return String(card.source || 'tmdb') + ':' + (card.original_name || card.first_air_date || card.media_type === 'tv' ? 'tv' : 'movie') + ':' + card.id;
    }
    function normalizeLayout(value, discovered) {
        var result = [], seen = Object.create(null);
        (Array.isArray(value) ? value : []).concat(discovered || []).forEach(function (item) {
            if (!item || typeof item !== 'object') return;
            var key = cleanText(item.key, 600);
            if (!key || seen[key]) return;
            seen[key] = true;
            result.push({ key: key, title: cleanText(item.title, 180) || 'Добірка', hidden: item.hidden === true });
        });
        return result;
    }
    function editLayout(value, key, operation) {
        var result = normalizeLayout(value), index = -1;
        result.forEach(function (item, i) { if (item.key === key) index = i; });
        if (index < 0) return result;
        if (operation === 'toggle') result[index].hidden = !result[index].hidden;
        else {
            var destination = Math.max(0, Math.min(result.length - 1, index + (operation === 'up' ? -1 : operation === 'down' ? 1 : 0)));
            result.splice(destination, 0, result.splice(index, 1)[0]);
        }
        return result;
    }
    function remainingTime(state) {
        return state && state.duration > 0 && state.time > 0 ? Math.max(0, state.duration - state.time) : null;
    }
    function blendColor(top, base, alpha) {
        var color = '#';
        for (var i = 1; i < 7; i += 2) color += ('0' + Math.round(parseInt(top.slice(i, i + 2), 16) * alpha + parseInt(base.slice(i, i + 2), 16) * (1 - alpha)).toString(16)).slice(-2);
        return color;
    }
    function luminance(color) {
        var values = [1, 3, 5].map(function (i) { var value = parseInt(color.slice(i, i + 2), 16) / 255; return value <= .04045 ? value / 12.92 : Math.pow((value + .055) / 1.055, 2.4); });
        return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
    }
    function contrastRatio(a, b) {
        var light = luminance(a), dark = luminance(b);
        return (Math.max(light, dark) + .05) / (Math.min(light, dark) + .05);
    }
    function contrastInk(backgrounds) {
        var white = Math.min.apply(Math, backgrounds.map(function (bg) { return contrastRatio('#ffffff', bg); }));
        var dark = Math.min.apply(Math, backgrounds.map(function (bg) { return contrastRatio('#07111f', bg); }));
        if (Math.max(white, dark) < 4.5) {
            var black = Math.min.apply(Math, backgrounds.map(function (bg) { return contrastRatio('#000000', bg); }));
            if (black > Math.max(white, dark)) return { color: '#000000', ratio: black };
        }
        return { color: white >= dark ? '#ffffff' : '#07111f', ratio: Math.max(white, dark) };
    }
    function releaseDuration(card) {
        card = card || {};
        var series = !!(card.original_name || card.first_air_date || card.media_type === 'tv' || card.number_of_seasons);
        var minutes = metricNumber(card.runtime);
        if (series) {
            var durations = Array.isArray(card.episode_run_time) ? card.episode_run_time : [];
            durations = durations.map(metricNumber).filter(function (value) { return value > 0; });
            if (!durations.length && Array.isArray(card.seasons)) card.seasons.forEach(function (season) {
                (Array.isArray(season.episodes) ? season.episodes : []).forEach(function (episode) { var value = metricNumber(episode.runtime); if (value > 0) durations.push(value); });
            });
            minutes = durations.length ? Math.round(durations.reduce(function (total, value) { return total + value; }, 0) / durations.length) :
                metricNumber(card.last_episode_to_air && card.last_episode_to_air.runtime);
        }
        return { minutes: minutes > 0 ? Math.round(minutes) : 0, series: series };
    }
    function metricNumber(value) {
        if (typeof value === 'number') return isFinite(value) && value >= 0 ? value : null;
        if (typeof value !== 'string' || !/^\s*\d+(?:[.,]\d+)?\s*$/.test(value)) return null;
        return Number(value.trim().replace(',', '.'));
    }
    function ratingTone(value) {
        var number = metricNumber(value);
        return number === null || number === 0 || number > 10 ? 'neutral' : number >= 7 ? 'good' : number >= 5 ? 'warning' : 'bad';
    }
    function ageTone(value) {
        var text = String(value || '').toUpperCase();
        var match = text.match(/\d+/);
        if (match) { var age = Number(match[0]); return age >= 18 ? 'bad' : age >= 16 ? 'orange' : age >= 12 ? 'warning' : 'good'; }
        return /TV-MA/.test(text) ? 'bad' : /^R$/.test(text) ? 'orange' : /^(G|PG|TV-G|TV-Y)$/.test(text) ? 'good' : 'neutral';
    }
    function statusTone(value) {
        var text = String(value || '').toLowerCase();
        return /cancel|скас|отмен/.test(text) ? 'bad' : /ended|released|заверш|закін|випущ/.test(text) ? 'good' : /returning|ongoing|онго|трива|продовж/.test(text) ? 'warning' : 'info';
    }
    function torrentTones(data) {
        data = data || {};
        var seeds = metricNumber(data.seeds);
        var bitrate = metricNumber(data.bitrate);
        var speed = metricNumber(data.speedMbps);
        var level = seeds === null ? 'neutral' : seeds >= 20 ? 'good' : seeds >= 5 ? 'warning' : 'bad';
        if (speed !== null) level = bitrate > 0 ? speed >= bitrate * 1.5 ? 'good' : speed >= bitrate ? 'warning' : 'bad' : speed >= 20 ? 'good' : speed >= 5 ? 'warning' : 'bad';
        return { torrent: level, bitrate: bitrate === null || bitrate === 0 ? 'neutral' : bitrate >= 15 ? 'good' : bitrate >= 5 ? 'warning' : 'bad', measured: speed !== null };
    }

    var core = { normalizeLayout: normalizeLayout, editLayout: editLayout, cardIdentity: cardIdentity, remainingTime: remainingTime, contrastRatio: contrastRatio, contrastInk: contrastInk, blendColor: blendColor, releaseDuration: releaseDuration, metricNumber: metricNumber, ratingTone: ratingTone, ageTone: ageTone, statusTone: statusTone, torrentTones: torrentTones, featuredQuery: featuredQuery, resumeState: resumeState, minuteLabel: minuteLabel, normalizeButtons: normalizeButtons, editButtons: editButtons, safeLink: safeLink, defaults: copy(DEFAULT_BUTTONS) };
    if (typeof module !== 'undefined' && module.exports) module.exports = core;
    if (!global || !global.document) return;
    if (global.MyLampaSkin) return;

    var Lampa;
    var $;
    var ready = false;
    var buttons = [];
    var menu = [];
    var nav;
    var menuObserver;
    var syncTimer;
    var navSignature = '';
    var editorController = 'settings_component';
    var palettes = { blue: '#78a0ff', sky: '#70c5ff', cyan: '#56d5dc', mint: '#91cdbb', emerald: '#67d6a0', lime: '#badb74', amber: '#deb789', gold: '#f1ce73', orange: '#ffb06b', coral: '#ff908c', red: '#ff7c84', pink: '#eda0d4', violet: '#b6a2f5', white: '#dce9f7' };
    var colorOptions = { theme: 'За темою', blue: 'Синій', sky: 'Блакитний', cyan: 'Бірюзовий', mint: "М'ятний", emerald: 'Смарагдовий', lime: 'Лаймовий', amber: 'Теплий', gold: 'Золотий', orange: 'Помаранчевий', coral: 'Кораловий', red: 'Червоний', pink: 'Рожевий', violet: 'Фіолетовий', white: 'Крижаний білий' };
    function colorTint(color, alpha) {
        return 'rgba(' + parseInt(color.slice(1, 3), 16) + ',' + parseInt(color.slice(3, 5), 16) + ',' + parseInt(color.slice(5, 7), 16) + ',' + alpha + ')';
    }
    var themes = {
        cinema: { label: 'MyLampa', accent: '#78a0ff', base: '#0c111b', backdrop: '#0c111b', panel: '#141c2a', alpha: 1, blur: 0, image: .12, radius: 14, button: '.65em', panelRadius: '.7em', card: 'outline_glow', menu: 'fill', fill: 'solid', ink: '#0c1630', glow: .4, lift: 1, shade: .95 },
        netflix: { label: 'Netflix', accent: '#e50914', base: '#141414', backdrop: '#141414', panel: '#191919', alpha: .98, blur: 0, image: .06, radius: 6, button: '.25em', panelRadius: '.35em', card: 'outline_glow', menu: 'fill', fill: 'solid', ink: '#ffffff', glow: .55, lift: 1.025, shade: .98 },
        oled: { label: 'AMOLED', accent: '#dce9f7', base: '#000000', backdrop: '#000000', panel: '#080808', alpha: 1, blur: 0, image: 0, radius: 0, button: '.15em', panelRadius: '.2em', card: 'outline', menu: 'outline', fill: 'soft', ink: '#ffffff', glow: 0, lift: 1, shade: 1 },
        glass: { label: 'Glass', accent: '#91cdbb', base: '#101b31', backdrop: 'radial-gradient(ellipse at 80% 10%,#36546a 0%,transparent 55%),linear-gradient(145deg,#172236,#102b31)', panel: '#1c2d42', alpha: .52, blur: 20, image: .3, radius: 20, button: '1.3em', panelRadius: '1.3em', card: 'outline_glow', menu: 'fill', fill: 'glass', ink: '#ffffff', glow: .22, lift: 1.01, shade: .76 },
        neon: { label: 'Neon', accent: '#56d5dc', base: '#0a0815', backdrop: 'radial-gradient(ellipse at 75% 0%,#30153e 0%,transparent 65%),linear-gradient(160deg,#130a24,#050b15)', panel: '#100d22', alpha: .78, blur: 8, image: .16, radius: 8, button: '.3em', panelRadius: '.45em', card: 'outline_glow', menu: 'glow', fill: 'soft', ink: '#ffffff', glow: .85, lift: 1.015, shade: .9 },
        aurora: { label: 'Aurora', accent: '#67d6a0', base: '#102b30', backdrop: 'radial-gradient(ellipse at 15% 0%,#23624f 0%,transparent 60%),linear-gradient(135deg,#102b30,#17283d)', panel: '#142e35', alpha: .82, blur: 12, image: .25, radius: 18, button: '.9em', panelRadius: '1em', card: 'glow', menu: 'fill', fill: 'gradient', ink: '#ffffff', glow: .45, lift: 1.015, shade: .82 },
        nord: { label: 'Nord', accent: '#70c5ff', base: '#232d3e', backdrop: 'linear-gradient(135deg,#293648,#1c2636)', panel: '#2b3749', alpha: .96, blur: 0, image: .08, radius: 8, button: '.4em', panelRadius: '.5em', card: 'outline', menu: 'stripe', fill: 'soft', ink: '#ffffff', glow: 0, lift: 1, shade: .92 },
        velvet: { label: 'Velvet', accent: '#f1ce73', base: '#1d171c', backdrop: 'radial-gradient(ellipse at 70% 0%,#49302c 0%,transparent 60%),linear-gradient(135deg,#231b25,#17151b)', panel: '#2b2029', alpha: .94, blur: 6, image: .14, radius: 20, button: '1.6em', panelRadius: '1.2em', card: 'glow', menu: 'fill', fill: 'gradient', ink: '#ffffff', glow: .3, lift: 1, shade: .9 }
    };
    var themeOptions = {};
    Object.keys(themes).forEach(function (key) { themeOptions[key] = themes[key].label; });
    var changingPreset = false;
    function applyPresetDefaults() {
        changingPreset = true;
        ['accent', 'card_focus', 'menu_focus', 'radius', 'menu_surface', 'glow'].forEach(function (name) { Lampa.Storage.set(PREFIX + name, 'theme'); });
        changingPreset = false;
        if (Lampa.Params && Lampa.Params.update) $('.settings-param[data-name^="' + PREFIX + '"][data-type="select"]').each(function () { Lampa.Params.update($(this)); });
        applyAppearance();
    }
    var definitions = [
        ['enabled', 'trigger', true, 'Увімкнути MyLampa skin'],
        ['home_editor', 'button', null, 'Редактор головної', null, 'Порядок і видимість продовження перегляду та добірок, зокрема інших плагінів. Банер налаштовується окремо в «В центрі уваги».'],
        ['lightweight', 'trigger', false, 'Полегшений режим', null, 'Для слабких ТВ: без розмиття, сяйва та анімацій теми. Кольори, форма й налаштування зберігаються.'],
        ['card_scale', 'select', '100', 'Розмір карток', { '90': 'Компактний — 90%', '100': 'Стандартний — 100%', '110': 'Збільшений — 110%', '125': 'Великий для ТВ — 125%', '150': 'Дуже великий для ТВ — 150%' }, '100% — як у стандартній Lampa. Змінює лише картки в каталогах та продовженні перегляду.'],
        ['card_header', 'trigger', true, 'Виїзна верхня панель у картці', null, 'У картці релізу панель прихована. З’являється при переході пультом угору до панелі, прокручуванні вгору або наведенні на верхній край екрана. На телефоні: свайп униз показує панель, угору — ховає.'],
        ['theme', 'select', 'cinema', 'Стиль теми', themeOptions, 'Фон, прозорість панелей, форма кнопок і підсвітка. Вибір стилю застосовує його оформлення; нижче можна змінити деталі.'],
        ['theme_preview', 'button', null, 'Переглянути теми', null, 'Зразки фону, меню та карток перед застосуванням.'],
        ['accent', 'select', 'theme', 'Колір теми', colorOptions],
        ['card_focus', 'select', 'theme', 'Підсвітка карток', { theme: 'За темою', outline: 'Рамка', glow: "М'яке сяйво", outline_glow: 'Рамка та сяйво', double: 'Подвійна рамка' }],
        ['menu_focus', 'select', 'theme', 'Підсвітка меню та кнопок', { theme: 'За темою', fill: 'Заливка', outline: 'Рамка', glow: 'Сяйво', stripe: 'Акцентна смуга' }],
        ['glow', 'select', 'theme', 'Свічення', { theme: 'За темою', off: 'Без свічення', soft: "М'яке", strong: 'Виразне' }],
        ['menu_surface', 'select', 'theme', 'Прозорість меню та панелей', { theme: 'За темою', solid: 'Непрозорі', frosted: 'Матові', transparent: 'Прозоре скло' }],
        ['radius', 'select', 'theme', 'Заокруглення карток', { theme: 'За темою', '0': 'Без заокруглення', '8': 'Невелике', '14': 'Помірне', '20': 'Велике' }],
        ['sidebar', 'select', 'rail', 'Бічне меню', { rail: 'Іконки, підписи при відкритті', expanded: 'Іконки та підписи', hidden: 'Приховане' }, 'Приховане меню відкривається стрілкою вліво з краю контенту або натисканням на логотип Lampa.'],
        ['hero_settings', 'button', null, 'В центрі уваги', null, 'Великий банер на головній сторінці, у вкладках «Фільми» та «Серіали». Налаштувати показ для кожної вкладки.'],
        ['resume', 'trigger', true, 'Продовжити перегляд'],
        ['resume_restore', 'button', null, 'Повернути приховані картки продовження', null, 'Повертає картки, прибрані через довге натискання. Історія й прогрес не видаляються.'],
        ['clock', 'trigger', true, 'Годинник, дата й день тижня'],
        ['button_icons', 'trigger', true, 'Іконки верхніх кнопок'],
        ['colored_buttons', 'trigger', true, 'Кольорові кнопки', null, 'Лише торенти, трейлер та обране у картці релізу. Іконки онлайн залишаються штатними.'],
        ['colored_metadata', 'trigger', true, 'Кольорові рейтинги, вік та інформація', null, 'Дані на сторінці релізу — за значенням. Оцінки на постерах залишаються штатними.'],
        ['torrent_colors', 'trigger', true, 'Кольорова рамка блоку торента і бітрета', null, 'Роздача: за сідами, під час перегляду — за виміряною швидкістю. Бітрейт — за обсягом даних за секунду.']
    ];
    var bannerDefinitions = [
        ['hero_home', 'trigger', true, 'Головна', null, 'Великий банер на головній сторінці.'],
        ['hero_movies', 'trigger', true, 'Фільми', null, 'Банер із трендовими фільмами у вкладці «Фільми».'],
        ['hero_series', 'trigger', true, 'Серіали', null, 'Банер із трендовими серіалами у вкладці «Серіали».'],
        ['hero_type', 'select', 'all', 'Добірка на головній', { all: 'Фільми та серіали', movie: 'Фільми', tv: 'Серіали' }],
        ['hero_interval', 'select', '15', 'Зміна банера', { '0': 'Лише вручну', '15': 'Кожні 15 секунд', '30': 'Кожні 30 секунд' }]
    ];
    function bannerSlot(name, object) {
        if (name === 'main') return 'home';
        if (name !== 'category' || object.genres || object.genre) return '';
        return object.url === 'movie' ? 'movies' : object.url === 'tv' ? 'series' : '';
    }
    function openBannerSettings() {
        Lampa.Settings.create(COMPONENT + '_banner', {
            onBack: function () { Lampa.Settings.create(COMPONENT, { last_index: definitions.map(function (item) { return item[0]; }).indexOf('hero_settings') }); }
        });
    }
    function setting(name, fallback) {
        if (typeof fallback === 'boolean') {
            // Storage.get can replace a cached boolean false with its fallback.
            // Read the serialized value so switching the theme off stays reliable.
            var stored = Lampa.Storage.value(PREFIX + name);
            if (stored === '' || stored === null || typeof stored === 'undefined') return fallback;
            return stored !== false && stored !== 'false' && stored !== 0 && stored !== '0';
        }
        return Lampa.Storage.get(PREFIX + name, fallback);
    }
    function loadButtons() { buttons = normalizeButtons(Lampa.Storage.get(BUTTONS_KEY, null)); }
    function saveButtons(next) {
        buttons = normalizeButtons(next);
        Lampa.Storage.set(BUTTONS_KEY, buttons);
        renderNavigation();
        resizeHeader();
    }
    function notify(text) { if (Lampa.Noty) Lampa.Noty.show(text); }
    function collectMenu() {
        var found = [];
        var counts = {};
        $('.menu .menu__item').each(function () {
            var element = $(this);
            var title = cleanText(element.find('.menu__text').text()) || cleanText(element.text());
            var action = element.attr('data-action');
            var component = element.attr('data-component');
            var base = action ? 'action:' + action : component ? 'component:' + component : 'custom:' + fingerprint(title + '|' + (element.attr('href') || ''));
            counts[base] = (counts[base] || 0) + 1;
            var key = base + (counts[base] > 1 ? ':' + counts[base] : '');
            found.push({ key: key, title: title || action || component || 'Пункт меню', element: element, hidden: element.hasClass('hide') || element.hasClass('hidden') });
        });
        menu = found;
        return found;
    }
    function findMenu(key) {
        for (var i = 0; i < menu.length; i++) if (menu[i].key === key) return menu[i];
        return null;
    }
    function titleFor(entry) {
        var item = findMenu(entry.key);
        return entry.label || (entry.type === 'link' ? 'Посилання' : item ? item.title : 'Пункт тимчасово недоступний');
    }
    function activeKey() {
        var activity = Lampa.Activity && Lampa.Activity.active && Lampa.Activity.active();
        if (!activity) return '';
        var object = activity.object || activity;
        if (object.component === 'main') return 'action:main';
        if (object.component === 'category' && object.url === 'movie') return String(object.genres) === '16' ? 'action:cartoon' : 'action:movie';
        if (object.component === 'category' && object.url === 'tv') return 'action:tv';
        if (object.component === 'bookmarks') return 'action:favorite';
        if (object.component === 'favorite') return object.type === 'history' ? 'action:history' : 'action:favorite';
        return 'action:' + (object.component || '');
    }
    var headerTouchMode = false;
    var lastHeaderTouch = 0;
    var headerPeek = false;
    var headerPeekTimer;
    var currentHeaderActivity;
    var layoutEnabled;
    // Writing a root variable, even with the same value, can restyle the whole page.
    function setRootVariable(name, value) {
        var style = document.documentElement.style;
        if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
    }
    function applyCardSize() {
        if (!ready) return;
        // Keep the responsive native interface size; the multiplier belongs only to catalog cards.
        var nativeSize = parseFloat(document.body.style.fontSize);
        if (!(nativeSize > 0)) nativeSize = 16;
        var choice = String(setting('card_scale', '100'));
        var scale = ['90', '100', '110', '125', '150'].indexOf(choice) >= 0 ? Number(choice) / 100 : 1;
        var rootStyle = document.documentElement.style;
        var enabled = setting('enabled', true);
        var changed = layoutEnabled !== enabled || rootStyle.getPropertyValue('--mls-native-size') !== nativeSize + 'px' || rootStyle.getPropertyValue('--mls-card-scale') !== String(scale);
        layoutEnabled = enabled;
        setRootVariable('--mls-native-size', nativeSize + 'px');
        setRootVariable('--mls-card-scale', String(scale));
        rootStyle.removeProperty('--mls-scale');
        if (changed && Lampa.Layer && Lampa.Layer.update) Lampa.Layer.update();
        resizeHeader();
    }
    function resizeHeader() {
        if (!ready || !setting('enabled', true)) return;
        var head = Lampa.Head.render()[0];
        if (head) setRootVariable('--mls-head-height', Math.ceil(head.getBoundingClientRect().height) + 'px');
        var navigation = document.querySelector('.navigation-bar');
        var bottomHeight = navigation && !document.body.classList.contains('orientation--landscape') ? navigation.getBoundingClientRect().height : 0;
        setRootVariable('--mls-card-height', Math.max(0, global.innerHeight - bottomHeight) + 'px');
    }
    function floatingCardHeader() {
        var activity = Lampa.Activity.active();
        var object = activity && (activity.object || activity);
        return ready && setting('enabled', true) && setting('card_header', true) && object && object.component === 'full';
    }
    function syncCardHeader() {
        if (!ready) return;
        var floating = floatingCardHeader();
        var activity = Lampa.Activity.active();
        var activityChanged = activity !== currentHeaderActivity;
        if (activityChanged || !floating) {
            clearTimeout(headerPeekTimer);
            headerPeek = false;
            currentHeaderActivity = activity;
        }
        var name = Lampa.Controller.enabled().name;
        var inContent = ['content', 'full_start', 'items_line', 'mls_home'].indexOf(name) >= 0;
        var hidden = floating && (inContent || headerTouchMode && name === 'head') && !headerPeek;
        var body = $('body');
        var changed = body.hasClass('mls-card-header') !== !!floating || body.hasClass('mls-head-hidden') !== !!hidden;
        body.toggleClass('mls-card-header', !!floating).toggleClass('mls-head-hidden', !!hidden);
        var component = activity && activity.activity && activity.activity.component;
        if (floating && component && component.scroll && component.scroll.render) $(component.scroll.render(true)).attr('data-mls-card-scroll', 'true');
        if (changed && Lampa.Layer && Lampa.Layer.update) Lampa.Layer.update();
        // This runs on every remote key. ResizeObserver already reports header changes, so measure only when needed.
        if (changed || activityChanged || headerTouchMode || !global.ResizeObserver) resizeHeader();
    }
    function peekCardHeader() {
        if (!floatingCardHeader()) return;
        headerPeek = true;
        clearTimeout(headerPeekTimer);
        headerPeekTimer = setTimeout(function () {
            var head = Lampa.Head.render()[0];
            if (!headerTouchMode && head && head.matches(':hover')) { peekCardHeader(); return; }
            if (headerPeek && floatingCardHeader() && Lampa.Controller.enabled().name === 'head') Lampa.Controller.toggle('content');
            headerPeek = false;
            syncCardHeader();
        }, 2200);
        syncCardHeader();
    }
    function initInterfaceLayout() {
        new MutationObserver(applyCardSize).observe(document.body, { attributes: true, attributeFilter: ['style'] });
        Lampa.Controller.listener.follow('toggle', syncCardHeader);
        Lampa.Listener.follow('resize_end', function () { applyCardSize(); syncCardHeader(); });
        document.addEventListener('wheel', function (event) {
            if (!floatingCardHeader() || !$(event.target).closest('.wrap__content').length) return;
            if (event.deltaY < 0) peekCardHeader();
            else if (event.deltaY > 0) { clearTimeout(headerPeekTimer); headerPeek = false; syncCardHeader(); }
        }, { passive: true });
        headerTouchMode = document.body.classList.contains('touch-device') || !!(global.matchMedia && global.matchMedia('(pointer:coarse)').matches);
        var touch;
        function hideTouchHeader() {
            clearTimeout(headerPeekTimer);
            headerPeek = false;
            if (floatingCardHeader() && Lampa.Controller.enabled().name === 'head') Lampa.Controller.toggle('content');
            syncCardHeader();
        }
        document.addEventListener('touchstart', function (event) {
            headerTouchMode = true;
            lastHeaderTouch = Date.now();
            touch = null;
            if (!floatingCardHeader() || event.touches.length !== 1) return;
            var point = event.touches[0];
            var inHead = !!$(event.target).closest('.head').length;
            if (!inHead && !$(event.target).closest('.wrap__content').length) return;
            touch = { x: point.clientX, y: point.clientY, head: inHead, moved: false, shown: false };
            if (inHead) peekCardHeader();
        }, { passive: true });
        document.addEventListener('touchmove', function (event) {
            if (!touch || !floatingCardHeader() || event.touches.length !== 1 || touch.head) return;
            var point = event.touches[0], dx = point.clientX - touch.x, dy = point.clientY - touch.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) > 12) touch.moved = true;
            if (!touch.shown && Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx) * 1.3) {
                touch.shown = true;
                if (dy > 0) peekCardHeader();else hideTouchHeader();
            }
        }, { passive: true });
        document.addEventListener('touchend', function () {
            var ended = touch;
            touch = null;
            if (!ended || !floatingCardHeader()) return;
            if (ended.head) peekCardHeader();
            else if (!ended.moved) setTimeout(hideTouchHeader, 0);
        }, { passive: true });
        document.addEventListener('touchcancel', function () { touch = null; }, { passive: true });
        document.addEventListener('mousemove', function (event) {
            if (Date.now() - lastHeaderTouch < 800 || event.sourceCapabilities && event.sourceCapabilities.firesTouchEvents) return;
            headerTouchMode = false;
            if (event.clientY <= 12) peekCardHeader();
        }, { passive: true });
        document.addEventListener('keydown', function () { headerTouchMode = false; touch = null; headerPeek = false; clearTimeout(headerPeekTimer); setTimeout(syncCardHeader, 0); }, true);
        Lampa.Head.render().on('mouseleave.mylampaSkin', function () {
            if (headerTouchMode) return;
            if (headerPeek && floatingCardHeader() && Lampa.Controller.enabled().name === 'head') Lampa.Controller.toggle('content');
            headerPeek = false;
            clearTimeout(headerPeekTimer);
            syncCardHeader();
        });
    }
    function updateActive() {
        if (!nav) return;
        var key = activeKey();
        nav.find('.mls-top-button').each(function () {
            var selected = $(this).attr('data-mls-key') === key;
            $(this).toggleClass('mls-current', selected).attr('aria-current', selected ? 'page' : 'false');
        });
    }
    function triggerEntry(id) {
        collectMenu();
        var entry = buttons.filter(function (item) { return item.id === id; })[0];
        if (!entry) return;
        if (entry.type === 'link') {
            var url = safeLink(entry.url);
            if (url) global.open(url, '_blank', 'noopener,noreferrer');
            return;
        }
        var target = findMenu(entry.key);
        if (!target) { notify('Цей пункт меню ще не завантажений. Налаштування кнопки збережено.'); return; }
        // Retain the original native/plugin action, including delegated menu handlers.
        target.element.trigger('hover:enter');
    }
    function renderNavigation() {
        if (!ready) return;
        var focusedId = nav && nav.find('.mls-top-button.focus').attr('data-mls-id');
        collectMenu();
        var enabled = setting('enabled', true);
        $('.menu .menu__item').removeClass('mls-promoted');
        if (!enabled) {
            if (nav) { nav.remove(); nav = null; }
            navSignature = '';
            if (Lampa.Controller.enabled().name === 'head') Lampa.Controller.toggle('head');
            return;
        }
        buttons.forEach(function (entry) {
            var target = entry.type === 'menu' ? findMenu(entry.key) : null;
            if (target && entry.key !== 'action:settings') target.element.addClass('mls-promoted');
        });
        var signature = JSON.stringify(buttons.map(function (entry) {
            var item = findMenu(entry.key);
            var iconItem = findMenu(entry.icon) || item || findMenu('action:catalog');
            return [entry.id, entry.type, entry.key, entry.url, titleFor(entry), !!item, iconItem && iconItem.element.find('.menu__ico').html()];
        }));
        if (nav && nav[0].isConnected !== false && signature === navSignature) { updateActive(); return; }
        navSignature = signature;
        if (nav) nav.remove();
        nav = $('<div class="mls-top-nav" role="navigation" aria-label="Верхні розділи"></div>');
        buttons.forEach(function (entry) {
            var title = titleFor(entry);
            var target = findMenu(entry.key);
            var iconItem = findMenu(entry.icon) || target || findMenu('action:catalog');
            var button = $('<div class="head__action selector mls-top-button" role="button"></div>');
            button.attr('data-mls-id', entry.id).attr('data-mls-key', entry.key).attr('aria-label', title).attr('title', title);
            if (entry.type === 'menu' && !target) button.addClass('mls-unavailable').attr('aria-disabled', 'true');
            if (iconItem) button.append(iconItem.element.find('.menu__ico').clone(false).addClass('mls-top-icon'));
            button.append($('<span class="mls-top-label"></span>').text(title));
            button.on('hover:enter', function () { triggerEntry(entry.id); });
            nav.append(button);
        });
        Lampa.Head.addElement(nav);
        updateActive();
        if (Lampa.Controller.enabled().name === 'head') {
            // Refresh the remote-control collection when late plugins change the bar.
            Lampa.Controller.toggle('head');
            if (focusedId) {
                var focused = nav.find('.mls-top-button').filter(function () { return $(this).attr('data-mls-id') === focusedId; });
                if (focused.length) Lampa.Controller.collectionFocus(focused, Lampa.Head.render(), true);
            }
        }
    }
    function themeFocusPaint(theme, accent, mode) {
        var background = colorTint(accent, .14), samples = [blendColor(accent, theme.panel, .14)];
        if (mode === 'fill') {
            background = theme.fill === 'glass' ? 'linear-gradient(135deg,' + colorTint(accent, .32) + ',' + colorTint(accent, .12) + ')' :
                theme.fill === 'gradient' ? 'linear-gradient(110deg,' + colorTint(accent, .65) + ',' + colorTint(accent, .2) + ')' : accent;
            samples = theme.fill === 'glass' ? [blendColor(accent, theme.panel, .32), blendColor(accent, theme.panel, .12)] :
                theme.fill === 'gradient' ? [blendColor(accent, theme.panel, .65), blendColor(accent, theme.panel, .2)] : [accent];
        }
        var ink = contrastInk(samples);
        if (ink.ratio < 4.5) {
            // A gradient can cross both light and dark values. Keep its tint in a safe dark range.
            background = 'linear-gradient(110deg,' + blendColor(accent, theme.panel, .22) + ',' + theme.panel + ')';
            ink = contrastInk([blendColor(accent, theme.panel, .22), theme.panel]);
        }
        return { background: background, color: ink.color };
    }
    function applyAppearance() {
        if (!ready) return;
        var enabled = setting('enabled', true);
        var body = $('body');
        body.toggleClass('mls-enabled', enabled);
        body.removeClass('mls-compact');
        body.toggleClass('mls-wide-sidebar', enabled && setting('sidebar', 'rail') === 'expanded');
        body.toggleClass('mls-hidden-sidebar', enabled && setting('sidebar', 'rail') === 'hidden');
        body.toggleClass('mls-no-clock', enabled && !setting('clock', true));
        body.toggleClass('mls-no-button-icons', enabled && !setting('button_icons', true));
        body.toggleClass('mls-colored-buttons', enabled && setting('colored_buttons', true));
        body.toggleClass('mls-colored-metadata', enabled && setting('colored_metadata', true));
        body.toggleClass('mls-torrent-colors', enabled && setting('torrent_colors', true));
        var lightweight = setting('lightweight', false);
        body.toggleClass('mls-lightweight', enabled && lightweight);
        body.toggleClass('mls-tv', enabled && !!(Lampa.Platform && Lampa.Platform.tv && Lampa.Platform.tv()));
        var themeKey = setting('theme', 'cinema');
        var theme = themes[themeKey] || themes.cinema;
        body.attr('data-mls-theme', themes[themeKey] ? themeKey : 'cinema');
        var accent = palettes[setting('accent', 'theme')] || theme.accent;
        var chosenRadius = String(setting('radius', 'theme'));
        var radius = ['0', '8', '14', '20'].indexOf(chosenRadius) >= 0 ? chosenRadius : String(theme.radius);
        var cardColor = accent;
        var menuColor = accent;
        var cardFocus = setting('card_focus', 'theme');
        var menuFocus = setting('menu_focus', 'theme');
        if (cardFocus === 'theme') cardFocus = theme.card;
        if (menuFocus === 'theme') menuFocus = theme.menu;
        var glowChoice = setting('glow', 'theme');
        var glow = glowChoice === 'off' ? 0 : glowChoice === 'soft' ? .25 : glowChoice === 'strong' ? .8 : theme.glow;
        if (lightweight) glow = 0;
        var glowSize = themeKey === 'neon' || glowChoice === 'strong' ? '2em' : '1.3em';
        var halo = glow ? ',0 0 ' + glowSize + ' ' + colorTint(accent, glow) : '';
        var cardShadows = {
            outline: '0 0 0 .16em ' + cardColor + (glowChoice !== 'theme' ? halo : ''),
            glow: '0 0 0 .08em ' + cardColor + halo,
            outline_glow: '0 0 0 .16em ' + cardColor + halo,
            double: '0 0 0 .12em ' + theme.base + ',0 0 0 .28em ' + cardColor + ',0 0 0 .4em ' + colorTint(cardColor, .28) + halo
        };
        var menuShadows = {
            fill: glow ? '0 .18em .9em ' + colorTint(menuColor, glow * .55) : 'none',
            outline: 'inset 0 0 0 2px ' + menuColor + (glowChoice !== 'theme' ? halo : ''),
            glow: 'inset 0 0 0 1px ' + menuColor + (glow ? ',0 0 1.2em ' + colorTint(menuColor, glow) : ''),
            stripe: 'inset 3px 0 0 ' + menuColor + (glowChoice !== 'theme' ? halo : '')
        };
        var surface = setting('menu_surface', 'theme');
        var alpha = surface === 'solid' ? 1 : surface === 'frosted' ? .78 : surface === 'transparent' ? .42 : theme.alpha;
        var blur = surface === 'solid' ? 0 : surface === 'frosted' ? 12 : surface === 'transparent' ? 20 : theme.blur;
        if (lightweight) { alpha = 1; blur = 0; }
        var accentText = contrastInk([accent]).color;
        var focusPaint = themeFocusPaint(theme, accent, menuFocus);
        var focusBackground = focusPaint.background, focusText = focusPaint.color;
        if (!lightweight && menuFocus === 'fill' && theme.fill === 'glass') menuShadows.fill = 'inset 0 0 0 1px ' + colorTint(accent, .6) + ',0 .5em 1.8em rgba(0,0,0,.3)';
        var iconBrightness = parseInt(focusText.slice(1, 3), 16) * .299 + parseInt(focusText.slice(3, 5), 16) * .587 + parseInt(focusText.slice(5, 7), 16) * .114;
        body.attr('data-mls-card-focus', cardShadows[cardFocus] ? cardFocus : theme.card);
        body.attr('data-mls-menu-focus', menuShadows[menuFocus] ? menuFocus : theme.menu);
        var variables = {
            '--mls-accent': accent, '--mls-accent-text': accentText, '--mls-card-color': cardColor,
            '--mls-card-shadow': cardShadows[cardFocus] || cardShadows[theme.card],
            '--mls-menu-color': menuColor, '--mls-menu-soft': colorTint(menuColor, .14),
            '--mls-menu-bg': focusBackground, '--mls-menu-text': focusText, '--mls-menu-icon-filter': iconBrightness > 145 ? 'none' : 'invert(1)',
            '--mls-menu-shadow': menuShadows[menuFocus] || menuShadows[theme.menu],
            '--mls-radius': radius + 'px', '--mls-button-radius': theme.button, '--mls-panel-radius': theme.panelRadius,
            '--mls-base': theme.base, '--mls-backdrop': theme.backdrop,
            '--mls-panel': colorTint(theme.panel, alpha), '--mls-panel-solid': theme.panel,
            '--mls-window-panel': colorTint(theme.panel, Math.max(alpha, .94)), '--mls-menu-panel': colorTint(theme.panel, Math.max(alpha, .92)),
            // blur(0) and scale(1) look like nothing but still cost the GPU an extra layer.
            '--mls-backdrop-filter': blur ? 'blur(' + blur + 'px)' : 'none', '--mls-line': colorTint(accent, themeKey === 'oled' ? .22 : .18),
            '--mls-image-opacity': String(lightweight ? 0 : theme.image), '--mls-focus-transform': lightweight || theme.lift === 1 ? 'none' : 'scale(' + theme.lift + ')',
            '--mls-shade-start': colorTint(theme.base, theme.shade), '--mls-shade-middle': colorTint(theme.base, .62),
            '--mls-overlay': '.65',
            '--mls-torrent-glow-size': glow ? (glow >= .7 ? '1.6em' : '1em') : '0px',
            '--mls-play-shadow': glow ? '0 .3em 1.2em ' + colorTint(accent, glow) : 'none'
        };
        Object.keys(variables).forEach(function (name) { setRootVariable(name, variables[name]); });
        renderNavigation();
        applyCardSize();
        syncCardHeader();
        syncHome(false);
        if (visualObserver) scheduleVisuals();
    }
    function returnToSettings() { Lampa.Controller.toggle(editorController); }
    function showPicker(title, items, onSelect, onBack) {
        Lampa.Select.show({ title: title, items: items, onSelect: onSelect, onBack: onBack || returnToSettings });
    }
    var HOME_LAYOUT_KEY = PREFIX + 'home_layout_v1';
    var RESUME_HIDDEN_KEY = PREFIX + 'resume_hidden_v1';
    var discoveredHomeRows = [{ key: 'resume', title: 'Продовжити перегляд' }];
    function homeLayout() {
        // Older releases stored banner visibility/order here. Only its dedicated settings now apply.
        return normalizeLayout(Lampa.Storage.get(HOME_LAYOUT_KEY, []), discoveredHomeRows).filter(function (row) { return row.key !== 'hero'; });
    }
    function rowKey(component, item) {
        if (item.mlsLayoutKey) return item.mlsLayoutKey;
        var data = item.data || {};
        var base = 'row:' + fingerprint(String(data.source || component.object && component.object.source || primarySource()) + ':' + String(data.url || data.id || data.title || 'collection'));
        component.mlsRowCounts = component.mlsRowCounts || Object.create(null);
        component.mlsRowCounts[base] = (component.mlsRowCounts[base] || 0) + 1;
        item.mlsLayoutKey = base + (component.mlsRowCounts[base] > 1 ? ':' + component.mlsRowCounts[base] : '');
        if (!isContinueRow(data)) discoveredHomeRows = normalizeLayout(discoveredHomeRows, [{ key: item.mlsLayoutKey, title: data.title || 'Добірка' }]);
        return item.mlsLayoutKey;
    }
    function openHomeEditor(capture) {
        if (capture) editorController = Lampa.Controller.enabled().name;
        var rows = homeLayout();
        var items = rows.map(function (row, index) {
            var off = row.hidden || row.key === 'resume' && !setting('resume', true);
            return { title: (index + 1) + '. ' + row.title, subtitle: off ? 'Приховано' : 'Показано', key: row.key };
        });
        items.push({ title: 'Відновити порядок і видимість блоків', key: 'reset' });
        if (rows.length === 1) items.push({ title: 'Відкрийте головну, щоб завантажити її добірки', separator: true });
        showPicker('Редактор головної', items, function (item) {
            if (item.key === 'reset') {
                Lampa.Storage.set(HOME_LAYOUT_KEY, []);
                Lampa.Storage.set(PREFIX + 'resume', true);
                openHomeEditor(false);
                return;
            }
            var selected = rows.filter(function (row) { return row.key === item.key; })[0];
            if (!selected) return;
            var hidden = selected.hidden || selected.key === 'resume' && !setting('resume', true);
            var actions = [{ title: hidden ? 'Показати блок' : 'Приховати блок', action: 'toggle' }];
            if (rows.indexOf(selected) > 0) actions.push({ title: 'Перемістити вище', action: 'up' });
            if (rows.indexOf(selected) < rows.length - 1) actions.push({ title: 'Перемістити нижче', action: 'down' });
            showPicker(selected.title, actions, function (action) {
                var layout = homeLayout();
                layout.forEach(function (row) { if (row.key === selected.key) row.hidden = hidden; });
                Lampa.Storage.set(HOME_LAYOUT_KEY, editLayout(layout, selected.key, action.action));
                if (action.action === 'toggle' && hidden && selected.key === 'resume') Lampa.Storage.set(PREFIX + 'resume', true);
                openHomeEditor(false);
            }, function () { openHomeEditor(false); });
        });
    }
    function hiddenResume() {
        var value = Lampa.Storage.get(RESUME_HIDDEN_KEY, []);
        return Array.isArray(value) ? value.filter(function (key) { return typeof key === 'string'; }) : [];
    }
    function restoreResume() {
        Lampa.Storage.set(RESUME_HIDDEN_KEY, []);
        notify('Приховані картки повернуто. Історію та прогрес збережено.');
    }
    function confirmAppearanceReset() {
        var previous = Lampa.Controller.enabled().name;
        showPicker('Відновити стандартне оформлення MyLampa?', [
            { title: 'Скасувати', action: 'cancel', selected: true },
            { title: 'Відновити оформлення', action: 'reset', subtitle: 'Тема, кольори, підсвітка, розмір карток, панелі та показ банерів/продовження. Верхні кнопки, порядок блоків, приховані картки й історія збережуться.' }
        ], function (item) {
            if (item.action === 'reset') {
                changingPreset = true;
                try { definitions.concat(bannerDefinitions).forEach(function (definition) { if (definition[1] !== 'button') Lampa.Storage.set(PREFIX + definition[0], definition[2]); }); }
                finally { changingPreset = false; }
                applyAppearance();
                syncHome(true);
                if (Lampa.Params && Lampa.Params.update) definitions.concat(bannerDefinitions).forEach(function (definition) {
                    if (definition[1] !== 'button') $('.settings-param[data-name="' + PREFIX + definition[0] + '"]').each(function () { Lampa.Params.update($(this)); });
                });
                notify('Стандартне оформлення MyLampa skin відновлено.');
            }
            Lampa.Controller.toggle(previous);
        }, function () { Lampa.Controller.toggle(previous); });
    }
    function openThemePreview() {
        var previous = Lampa.Controller.enabled().name;
        var html = $('<div class="mls-theme-previews"></div>');
        Object.keys(themes).forEach(function (key) {
            var theme = themes[key], paint = themeFocusPaint(theme, theme.accent, theme.menu);
            var tile = $('<div class="selector mls-theme-preview" role="button" tabindex="0"><div class="mls-preview-scene"><div class="mls-preview-menu"><span>Головна</span><span>Фільми</span><span>Серіали</span></div><div class="mls-preview-posters"><i></i><i></i><i></i></div></div><strong></strong><span class="mls-preview-apply"></span></div>');
            tile.attr('data-mls-preview', key).attr('aria-label', 'Застосувати тему ' + theme.label);
            tile[0].style.setProperty('--preview-base', theme.backdrop);
            tile[0].style.setProperty('--preview-panel', colorTint(theme.panel, theme.alpha));
            tile[0].style.setProperty('--preview-accent', theme.accent);
            tile[0].style.setProperty('--preview-focus', paint.background);
            tile[0].style.setProperty('--preview-ink', paint.color);
            tile[0].style.setProperty('--preview-radius', theme.radius + 'px');
            tile[0].style.setProperty('--preview-glow', theme.glow ? '0 0 1em ' + colorTint(theme.accent, theme.glow) : 'none');
            tile.find('strong').text(theme.label);
            tile.find('.mls-preview-apply').text(setting('theme', 'cinema') === key ? 'Поточна тема · застосувати знову' : 'Застосувати');
            tile.on('hover:enter', function () { Lampa.Storage.set(PREFIX + 'theme', key); Lampa.Modal.close(); Lampa.Controller.toggle(previous); });
            html.append(tile);
        });
        Lampa.Modal.open({ title: 'Перегляд тем — виберіть для застосування', size: 'large', html: html, onBack: function () { Lampa.Modal.close(); Lampa.Controller.toggle(previous); } });
    }
    function nextId() { return 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
    function changeButton(id, operation, data) { saveButtons(editButtons(buttons, operation, id, data)); }
    function chooseMenu(id) {
        collectMenu();
        var current = buttons.filter(function (entry) { return entry.id === id; })[0];
        var items = menu.map(function (entry) {
            return { title: entry.title, subtitle: entry.hidden ? 'Прихований у бічному меню' : '', key: entry.key, selected: !!current && current.key === entry.key };
        });
        showPicker(id ? 'Замінити пункт меню' : 'Додати верхню кнопку', items, function (item) {
            if (id) changeButton(id, 'update', { type: 'menu', key: item.key, url: '' });
            else changeButton('', 'add', { id: nextId(), type: 'menu', key: item.key, label: '' });
            openEditor(false);
        }, function () { openEditor(false); });
    }
    function renameButton(entry) {
        Lampa.Input.edit({ title: 'Назва кнопки', value: entry.label || titleFor(entry), free: true, nosave: true }, function (value) {
            if (typeof value === 'string') changeButton(entry.id, 'update', { label: cleanText(value) });
            openEditor(false);
        });
    }
    function chooseIcon(entry) {
        collectMenu();
        var items = [{ title: 'Автоматично', key: '', selected: !entry.icon }].concat(menu.map(function (item) {
            return { title: item.title, key: item.key, selected: entry.icon === item.key };
        }));
        showPicker('Іконка кнопки', items, function (item) { changeButton(entry.id, 'update', { icon: item.key }); openEditor(false); }, function () { openEditor(false); });
    }
    function editButton(id) {
        var entry = buttons.filter(function (item) { return item.id === id; })[0];
        if (!entry) { openEditor(false); return; }
        var index = buttons.indexOf(entry);
        var items = [
            { title: 'Перейменувати', action: 'rename' },
            { title: 'Замінити пункт меню', action: 'replace' },
            { title: 'Змінити іконку', action: 'icon' },
            { title: 'Стандартна назва', action: 'reset_name' }
        ];
        if (index > 0) items.push({ title: 'Перемістити ліворуч', action: 'left' });
        if (index < buttons.length - 1) items.push({ title: 'Перемістити праворуч', action: 'right' });
        items.push({ title: 'Видалити верхню кнопку', action: 'remove' });
        showPicker(titleFor(entry), items, function (item) {
            if (item.action === 'rename') { renameButton(entry); return; }
            if (item.action === 'replace') { chooseMenu(id); return; }
            if (item.action === 'icon') { chooseIcon(entry); return; }
            if (item.action === 'reset_name') changeButton(id, 'update', { label: '' });
            if (item.action === 'left') changeButton(id, 'move', -1);
            if (item.action === 'right') changeButton(id, 'move', 1);
            if (item.action === 'remove') changeButton(id, 'remove');
            openEditor(false);
        }, function () { openEditor(false); });
    }
    function resetButtons() {
        showPicker('Відновити верхні кнопки?', [{ title: 'Відновити', reset: true }, { title: 'Скасувати' }], function (item) {
            if (item.reset) saveButtons(copy(DEFAULT_BUTTONS));
            openEditor(false);
        }, function () { openEditor(false); });
    }
    function openEditor(captureController) {
        if (captureController !== false) {
            var enabled = Lampa.Controller.enabled();
            editorController = enabled && enabled.name || 'settings_component';
        }
        collectMenu();
        var items = buttons.map(function (entry, index) {
            var target = findMenu(entry.key);
            return { title: (index + 1) + '. ' + titleFor(entry), subtitle: entry.type === 'link' ? entry.url : target ? target.title : 'Плагін ще не завантажений', id: entry.id };
        });
        items.push({ title: 'Додати пункт меню', add: true });
        items.push({ title: 'Відновити стандартні кнопки', reset: true });
        showPicker('Верхні кнопки', items, function (item) {
            if (item.add) chooseMenu();
            else if (item.reset) resetButtons();
            else editButton(item.id);
        });
    }

    var homeInstances = [];
    var featuredCache = {};
    var homeSyncTimer;
    var homeSyncPending = false;
    var playSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
    var bookmarkSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    function primarySource() { return Lampa.Storage.field('source') || 'tmdb'; }
    function movieTitle(card) { return card.title || card.name || card.original_title || card.original_name || 'Без назви'; }
    function movieImage(card, wide, size) {
        if (wide && card.backdrop_path) return Lampa.Api.img(card.backdrop_path, size || 'w1280');
        var direct = wide ? card.cover || card.background || card.img : card.poster || card.img;
        if (direct) return direct;
        if (card.poster_path) return Lampa.Api.img(card.poster_path, 'w500');
        return card.poster || card.img || '';
    }
    function imageInto(element, card, wide, size) {
        var url = movieImage(card, wide, size);
        element.on('error', function () {
            var fallback = movieImage(card, false);
            if (fallback && element.attr('src') !== fallback) element.attr('src', fallback);
            else element.addClass('mls-image-missing');
        });
        if (url) element.attr('src', url);
    }
    function openMovie(card, resume) {
        var series = !!(card.original_name || card.first_air_date || card.number_of_seasons || card.media_type === 'tv');
        Lampa.Activity.push({ component: 'full', source: card.source || primarySource(), id: card.id, method: series ? 'tv' : 'movie', card: card, title: movieTitle(card), url: '', season: resume && resume.season || undefined, episode: resume && resume.episode || undefined });
    }
    function openHistory() { Lampa.Activity.push({ component: 'favorite', type: 'history', title: 'Історія перегляду', page: 1, url: '' }); }
    function isContinueRow(data) {
        return data && (data.mls_continue || data.title === Lampa.Lang.translate('title_continue') || data.title === Lampa.Lang.translate('title_watched'));
    }
    var resumeHashes = Object.create(null);
    function getResume(card) {
        var filename = Lampa.Timeline.filename ? Lampa.Timeline.filename() : 'file_view';
        return resumeState(card, Lampa.Storage.get('online_watched_last', {}), Lampa.Utils.hash, Lampa.Timeline.view, Lampa.Timeline.watched, Lampa.Storage.get(filename, {}), resumeHashes);
    }
    function continueCards() {
        var history = Lampa.Favorite.get({ type: 'history' }) || [];
        var hidden = hiddenResume();
        var finished = (Lampa.Favorite.get({ type: 'viewed' }) || []).concat(Lampa.Favorite.get({ type: 'thrown' }) || []);
        var result = [];
        // Stop at the visible limit. A series is always kept, so only films need their progress here.
        for (var i = 0; i < history.length && result.length < 20; i++) {
            var card = history[i];
            if (hidden.indexOf(cardIdentity(card)) >= 0 || isFinished(finished, card)) continue;
            if (!isSeries(card)) {
                var progress = getResume(card);
                if (!(progress.percent > 0 && progress.percent < 95)) continue;
            }
            result.push(copy(card));
        }
        return result;
    }
    function isFinished(finished, card) {
        return finished.some(function (other) { return other.id === card.id && other.source === card.source; });
    }
    function drawResumeCard(instance, card) {
        var root = $(instance.render(true));
        if (root.find('.mls-resume-overlay').length) return;
        root.addClass('mls-resume-card');
        var view = root.find('.card__view');
        var cover = $('<img class="mls-resume-cover" alt="" />');
        cover.attr('loading', 'lazy').attr('decoding', 'async');
        // A card is under 700px wide; the banner's w1280 image takes 2.7 times more memory to decode.
        imageInto(cover, card, true, 'w780');
        var labels = '';
        var overlay = $('<div class="mls-resume-overlay"><div class="mls-resume-play"></div><div class="mls-resume-text"><div class="mls-resume-title"></div><div class="mls-resume-episode"></div></div><div class="mls-resume-time"></div></div>');
        overlay.find('.mls-resume-play').html(playSvg);
        overlay.find('.mls-resume-title').text(movieTitle(card));
        view.append(cover, overlay);
        function update() {
            var state = getResume(card);
            var remaining = remainingTime(state);
            var episode = state.episode ? 'S' + state.season + ' E' + state.episode + (state.name ? ' — ' + state.name : '') : state.series ? 'Продовжити серіал' : 'Продовжити фільм';
            var time = remaining !== null ? 'Залишилося ' + (remaining > 0 && remaining < 60 ? '< 1 хв' : minuteLabel(remaining)) : state.duration ? minuteLabel(state.time) + ' / ' + minuteLabel(state.duration) : state.percent ? Math.round(state.percent) + '% переглянуто' : '';
            if (labels !== episode + '|' + time) {
                labels = episode + '|' + time;
                overlay.find('.mls-resume-episode').text(episode);
                overlay.find('.mls-resume-time').text(time);
            }
            var line = view.find('.mls-resume-progress');
            if (!line.length || String(line.attr('data-hash') || '') !== String(state.hash || '')) {
                line.remove();
                line = state.hash ? $(Lampa.Timeline.render(state)) : $('<div class="time-line"><div></div></div>');
                line.addClass('mls-resume-progress');
                view.append(line);
            }
            line.removeClass('hide').find('>div').css('width', state.percent + '%');
            root.attr('data-mls-season', state.season).attr('data-mls-episode', state.episode).attr('data-mls-progress', state.percent);
        }
        update();
        if (Array.isArray(instance.menu_list)) instance.menu_list.push({ title: 'MyLampa skin', menu: function () {
            return setting('enabled', true) ? [{ title: 'Приховати з продовження', subtitle: 'Історія та прогрес залишаться збереженими', onSelect: function () {
                var key = cardIdentity(card), hidden = hiddenResume();
                if (key && hidden.indexOf(key) < 0) Lampa.Storage.set(RESUME_HIDDEN_KEY, hidden.concat(key));
                Lampa.Controller.toggle('content');
            } }] : [];
        } });
        instance.use({ onUpdate: update });
    }
    function styleContinue(item, data) {
        if (!isContinueRow(data)) return;
        item.use({
            onCreate: function () {
                $(item.render(true)).addClass('mls-resume-row');
                var more = $('<div class="items-line__more selector"></div>').text('Дивитися все').on('hover:enter', openHistory);
                $(item.render(true)).find('.items-line__head').append(more);
            },
            onVisible: function () {
                var root = $(item.render(true));
                var more = root.find('.items-line__more'); more.slice(1).remove(); more = more.first();
                if (!more.length) {
                    more = $('<div class="items-line__more selector"></div>');
                    root.find('.items-line__head').append(more);
                }
                more.text('Дивитися все').off('hover:enter').on('hover:enter', openHistory);
            },
            onlyMore: openHistory,
            onInstance: function (card, cardData) { card.use({ onCreate: function () { drawResumeCard(card, cardData); } }); }
        });
    }
    function customRow(root) {
        var row = new Lampa.Emit();
        row.html = root;
        row.last = null;
        row.dead = false;
        row.render = function (js) { return js ? root[0] : root; };
        function focusDelta(delta) {
            var selects = root.find('.selector').filter(function () { return this.offsetParent !== null; });
            var index = selects.index(row.last);
            if (index < 0) index = 0;
            var next = index + delta;
            if (next < 0) { row.emit('left'); return; }
            if (next < selects.length) Lampa.Controller.collectionFocus(selects.eq(next), root, true);
        }
        row.toggle = function () {
            if (row.dead) return;
            Lampa.Controller.add('mls_home', { link: row, toggle: function () {
                Lampa.Controller.collectionSet(root, false, true);
                Lampa.Controller.collectionFocus(row.last, root, true);
                row.emit('active');
                row.emit('toggle');
            }, right: function () { focusDelta(1); }, left: function () { focusDelta(-1); }, up: function () { row.emit('up'); }, down: function () { row.emit('down'); }, back: function () { row.emit('back'); } });
            Lampa.Controller.toggle('mls_home');
        };
        var controls = root.find('.selector');
        controls.on('hover:focus hover:hover hover:touch', function () { row.last = this; });
        // Hover and touch can start a scroll gesture; only remote focus should snap to a row.
        controls.on('hover:focus', function () {
            if (!Lampa.Controller.own(row) && ['content', 'items_line', 'head', 'mls_home'].indexOf(Lampa.Controller.enabled().name) >= 0) row.toggle();
        });
        row.destroy = function () { row.dead = true; clearInterval(row.timer); row.timer = null; root.remove(); row.emit('destroy'); };
        return row;
    }
    function heroRow(fixedType) {
        function selectedType() { return fixedType || setting('hero_type', 'all'); }
        var html = $('<section class="mls-home-row mls-hero" aria-label="В центрі уваги"><img class="mls-hero-image" alt=""/><div class="mls-hero-shade"></div><div class="mls-hero-content"><div class="mls-hero-eyebrow">В центрі уваги</div><h1 class="mls-hero-title">Завантажуємо добірку…</h1><div class="mls-hero-meta"></div><div class="mls-hero-description"></div><div class="mls-hero-actions"><div class="selector mls-hero-play mls-hero-button"></div><div class="selector mls-hero-book mls-hero-button"></div></div></div><div class="mls-hero-pagination"><div class="selector mls-hero-prev" aria-label="Попередній реліз">‹</div><span class="mls-hero-counter"></span><div class="selector mls-hero-next" aria-label="Наступний реліз">›</div></div></section>');
        html.find('.mls-hero-play').append(playSvg, $('<span></span>').text('Дивитися'));
        html.find('.mls-hero-book').append(bookmarkSvg, $('<span></span>').text('До обраного'));
        var row = customRow(html);
        row.touchGesture = null;
        row.touchActivationBlocked = 0;
        html[0].addEventListener('touchstart', function (event) {
            row.touchGesture = null;
            row.touchActivationBlocked = 0;
            if (event.touches.length !== 1) return;
            var point = event.touches[0];
            row.touchGesture = { id: point.identifier, x: point.clientX, y: point.clientY, horizontal: false };
        }, { passive: true });
        html[0].addEventListener('touchmove', function (event) {
            var gesture = row.touchGesture;
            if (!gesture || event.touches.length !== 1) { row.touchGesture = null; return; }
            var point = event.touches[0], dx = point.clientX - gesture.x, dy = point.clientY - gesture.y;
            if (!gesture.horizontal && Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { row.touchGesture = null; return; }
            if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.35) gesture.horizontal = true;
            if (gesture.horizontal) {
                row.touchActivationBlocked = Date.now() + 500;
                if (event.cancelable) event.preventDefault();
                event.stopPropagation();
            }
        }, { passive: false });
        html[0].addEventListener('touchend', function (event) {
            var gesture = row.touchGesture;
            row.touchGesture = null;
            if (!gesture || !gesture.horizontal) return;
            row.touchActivationBlocked = Date.now() + 500;
            for (var i = 0; i < event.changedTouches.length; i++) {
                var point = event.changedTouches[i];
                if (point.identifier !== gesture.id) continue;
                var dx = point.clientX - gesture.x, dy = point.clientY - gesture.y;
                if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.35) {
                    row.show(row.index + (dx < 0 ? 1 : -1));
                    row.refresh(false);
                }
                break;
            }
        }, { passive: true });
        html[0].addEventListener('touchcancel', function () { row.touchGesture = null; }, { passive: true });
        html[0].addEventListener('click', function (event) {
            if (Date.now() < row.touchActivationBlocked) { event.preventDefault(); event.stopImmediatePropagation(); }
        }, true);
        row.cards = [];
        row.index = 0;
        row.token = 0;
        row.card = null;
        function bookmark() {
            var checked = row.card && Lampa.Favorite.check(row.card).book;
            html.find('.mls-hero-book span').text(checked ? 'В обраному' : 'До обраного');
            html.find('.mls-hero-book').attr('aria-pressed', checked ? 'true' : 'false');
        }
        row.show = function (index) {
            if (row.dead || !row.cards.length) return;
            row.index = (index + row.cards.length) % row.cards.length;
            row.card = row.cards[row.index];
            var card = row.card;
            html.attr('data-mls-source', row.source).attr('data-mls-card-id', card.id).removeClass('mls-hero-loading mls-hero-error');
            var image = html.find('.mls-hero-image').removeClass('mls-image-missing').off('error');
            imageInto(image, card, true);
            html.find('.mls-hero-title').text(movieTitle(card));
            var year = (card.release_date || card.first_air_date || card.release_year || '').toString().slice(0, 4);
            var series = card.original_name || card.first_air_date || card.media_type === 'tv';
            var score = Number(card.vote_average || card.rating || 0);
            html.find('.mls-hero-meta').text((series ? 'Серіал' : 'Фільм') + (year ? ' · ' + year : '') + (score > 0 ? ' · ★ ' + score.toFixed(1) : ''));
            html.find('.mls-hero-description').text(card.overview || card.description || 'Один із популярних релізів зараз. Відкрийте картку, щоб обрати перегляд.');
            html.find('.mls-hero-counter').text((row.index + 1) + ' / ' + row.cards.length);
            html.find('.mls-hero-play span').text('Дивитися');
            bookmark();
        };
        function fetch() {
            var source = primarySource();
            var type = selectedType();
            var key = source + ':' + type;
            var token = ++row.token;
            row.source = source;
            row.type = type;
            row.card = null;
            row.cards = [];
            html.addClass('mls-hero-loading').removeClass('mls-hero-error').attr('data-mls-source', source).attr('data-mls-media', type);
            html.find('.mls-hero-image').removeAttr('src');
            html.find('.mls-hero-title').text('Завантажуємо добірку…');
            html.find('.mls-hero-description,.mls-hero-meta,.mls-hero-counter').text('');
            function receive(cards) {
                if (row.dead || row.token !== token || source !== primarySource()) return;
                row.cards = cards.filter(function (card) { return card && card.id && (card.title || card.name) && !card.adult; }).slice(0, 10);
                row.cards.forEach(function (card) { if (!card.source) card.source = source; });
                if (row.cards.length) row.show(0);else fail();
            }
            function fail() {
                if (row.dead || row.token !== token) return;
                delete featuredCache[key];
                html.removeClass('mls-hero-loading').addClass('mls-hero-error');
                html.find('.mls-hero-title').text('Добірка тимчасово недоступна');
                html.find('.mls-hero-description').text('Спробуйте оновити банер. Інші розділи Lampa залишаються доступними.');
                html.find('.mls-hero-play span').text('Оновити');
            }
            var cache = featuredCache[key];
            if (cache && Date.now() - cache.time < 10 * 60 * 1000) { receive(copy(cache.cards)); return; }
            try {
                Lampa.Api.list({ source: source, url: featuredQuery(source, type), page: 1 }, function (data) {
                    var cards = data && data.results || [];
                    if (cards.length) featuredCache[key] = { time: Date.now(), cards: copy(cards) };
                    receive(cards);
                }, fail);
            } catch (e) { fail(); }
        }
        html.find('.mls-hero-play').on('hover:enter', function () { if (Date.now() < row.touchActivationBlocked) return; if (row.card) openMovie(row.card);else fetch(); });
        html.find('.mls-hero-book').on('hover:enter', function () { if (Date.now() < row.touchActivationBlocked) return; if (row.card) { Lampa.Favorite.toggle('book', row.card); bookmark(); } });
        html.find('.mls-hero-prev').on('hover:enter', function () { if (Date.now() >= row.touchActivationBlocked) row.show(row.index - 1); });
        html.find('.mls-hero-next').on('hover:enter', function () { if (Date.now() >= row.touchActivationBlocked) row.show(row.index + 1); });
        row.refresh = function (force) {
            if (force || row.source !== primarySource() || row.type !== selectedType()) fetch();
            clearInterval(row.timer);
            row.timer = null;
            var seconds = Number(setting('hero_interval', '15'));
            var active = Lampa.Activity.active();
            var ownerActive = row.owner && active && active.activity && active.activity.component === row.owner;
            if (seconds > 0 && ownerActive && !document.hidden && !row.layoutHidden) row.timer = setInterval(function () {
                if (playerVisible()) return;
                var bounds = html[0].getBoundingClientRect();
                if (!row.dead && !document.hidden && !row.touchGesture && row.cards.length > 1 && !html.find('.focus').length && !document.querySelector('body.settings--open,body.selectbox--open,body.menu--open') && bounds.bottom > 0 && bounds.top < innerHeight) row.show(row.index + 1);
            }, seconds * 1000);
        };
        row.refresh(true);
        return row;
    }
    function emptyResumeRow() {
        var html = $('<section class="mls-home-row mls-resume-empty"><h2>Продовжити перегляд</h2><div class="mls-resume-empty-body"><div class="mls-resume-empty-icon"></div><div><strong>Тут буде ваше кіно</strong><p>Почніть перегляд — збережені фільми та серії з’являться тут.</p></div><div class="selector mls-hero-button mls-resume-catalog">Відкрити каталог</div></div></section>');
        html.find('.mls-resume-empty-icon').html(playSvg);
        html.find('.mls-resume-catalog').on('hover:enter', function () { collectMenu(); var catalog = findMenu('action:catalog'); if (catalog) catalog.element.trigger('hover:enter'); });
        return customRow(html);
    }
    function currentContent(component) {
        var active = Lampa.Activity.active();
        return active && active.activity && active.activity.component === component && ['content', 'items_line', 'mls_home'].indexOf(Lampa.Controller.enabled().name) >= 0;
    }
    function homeScrollAnchor(component) {
        if (!currentContent(component)) return null;
        var scroll = component.scroll, viewport = scroll.render(true), body = scroll.body(true);
        var bounds = viewport.getBoundingClientRect(), tv = Lampa.Platform.screen('tv');
        var origin = tv ? body.getBoundingClientRect().top : bounds.top;
        for (var i = 0; i < body.children.length; i++) {
            var node = body.children[i], rect = node.getBoundingClientRect();
            if (rect.bottom > bounds.top && rect.top < bounds.bottom) {
                return { node: node, top: rect.top - origin, position: scroll.position(), tv: tv };
            }
        }
        return null;
    }
    function restoreHomeScroll(component, anchor) {
        if (!anchor) return;
        var scroll = component.scroll, body = scroll.body(true);
        if (anchor.node.parentNode !== body) return;
        var origin = anchor.tv ? body : scroll.render(true);
        var delta = anchor.node.getBoundingClientRect().top - origin.getBoundingClientRect().top - anchor.top;
        // Native scrolling may already have anchored the row; TV scrolling uses a transform.
        if (anchor.tv && scroll.shift) {
            var shift = scroll.position() - anchor.position + delta;
            if (Math.abs(shift) >= 1) scroll.shift(shift);
        } else if (!anchor.tv && Math.abs(delta) >= 1) origin.scrollTop += delta;
    }
    function attachFront(component, front, focus) {
        var prior = component.items[component.active];
        component.items = front.concat(component.items.filter(function (item) { return front.indexOf(item) < 0; }));
        var body = component.scroll.body(true);
        for (var i = front.length - 1; i >= 0; i--) body.insertBefore(front[i].render(true), body.firstChild);
        component.active = focus ? 0 : Math.max(0, component.items.indexOf(prior));
        if (currentContent(component) && focus && component.items[0]) component.items[0].toggle();
    }
    function layoutHome(component, focus, anchor) {
        var state = component.mlsHome;
        if (!state || component.mlsSlot !== 'home') return;
        if (typeof anchor === 'undefined' && !focus) anchor = homeScrollAnchor(component);
        var prior = component.items[component.active], oldIndex = component.active;
        var rows = state.front.filter(function (item) { return item !== state.fallback && item !== state.hero; }).concat(state.original.filter(function (item) { return !setting('resume', true) || !isContinueRow(item.data); }));
        rows.forEach(function (item) { rowKey(component, item); });
        var config = homeLayout(), visible = state.hero ? [state.hero] : [];
        if (state.hero) state.hero.layoutHidden = false;
        config.forEach(function (entry) {
            rows.forEach(function (item) { if (item.mlsLayoutKey === entry.key && !entry.hidden) visible.push(item); });
        });
        rows.forEach(function (item) {
            var hidden = visible.indexOf(item) < 0;
            item.layoutHidden = hidden;
            if (hidden) $(item.render(true)).detach();
        });
        if (!visible.length) {
            if (!state.fallback) {
                var html = $('<section class="mls-home-row mls-resume-empty"><h2>Головна налаштована</h2><div class="mls-resume-empty-body"><p>Усі блоки приховані. Їх можна повернути в редакторі.</p><div class="selector mls-hero-button">Налаштувати головну</div></div></section>');
                html.find('.selector').on('hover:enter', function () { openHomeEditor(true); });
                state.fallback = customRow(html);
                component.emit('append', state.fallback);
                state.front.push(state.fallback);
            }
            visible.push(state.fallback);
        } else if (state.fallback) $(state.fallback.render(true)).detach();
        component.items = visible;
        var body = component.scroll.body(true);
        visible.forEach(function (item, index) {
            var node = item.render(true);
            $(node).attr('data-mls-row-key', item.mlsLayoutKey || 'empty');
            if (body.children[index] !== node) body.insertBefore(node, body.children[index] || null);
        });
        component.active = focus ? 0 : visible.indexOf(prior) >= 0 ? visible.indexOf(prior) : Math.min(oldIndex, visible.length - 1);
        restoreHomeScroll(component, anchor);
        if (state.hero) state.hero.refresh(false);
        if (currentContent(component) && (focus || prior && visible.indexOf(prior) < 0)) visible[component.active].toggle();
        if (Lampa.Layer) Lampa.Layer.visible(component.scroll.render(true));
    }
    function removeHome(component, silent) {
        if (!component.mlsHome) return;
        var state = component.mlsHome;
        var prior = component.items[component.active];
        component.items = state.original.slice();
        state.front.forEach(function (item) { item.destroy(); });
        component.items.forEach(function (item) { $(item.render(true)).removeAttr('data-mls-row-key'); component.scroll.body(true).appendChild(item.render(true)); });
        component.mlsHome = null;
        component.active = Math.max(0, component.items.indexOf(prior));
        $(component.html).removeClass('mls-main-page');
        if (!silent && currentContent(component) && component.items[component.active]) component.items[component.active].toggle();
    }
    function installHome(component, focus) {
        if (!component.items || component.mlsDead || !component.mlsBuilt) return;
        if (!setting('enabled', true)) { removeHome(component); return; }
        if (component.mlsHome) {
            if (component.mlsHome.hero) component.mlsHome.hero.refresh(false);
            return;
        }
        $(component.html).addClass('mls-main-page');
        var state = { front: [], original: component.items.slice(), hero: null, resume: null, resumeSignature: '' };
        component.mlsHome = state;
        if (setting('hero_' + component.mlsSlot, component.mlsSlot === 'home' ? setting('hero', true) : true)) {
            state.hero = heroRow(component.mlsSlot === 'movies' ? 'movie' : component.mlsSlot === 'series' ? 'tv' : '');
            state.hero.mlsLayoutKey = 'hero';
            state.hero.owner = component;
            $(state.hero.render(true)).attr('data-mls-tab', component.mlsSlot);
            component.emit('append', state.hero);
            state.front.push(state.hero);
        }
        if (component.mlsSlot === 'home' && setting('resume', true)) {
            var nativeItems = component.items.slice();
            nativeItems.forEach(function (item, index) {
                if (isContinueRow(item.data)) {
                    $(item.render(true)).detach();
                    component.items.splice(component.items.indexOf(item), 1);
                }
            });
            var cards = continueCards();
            if (cards.length) {
                component.emit('createAndAppend', { title: 'Продовжити перегляд', mls_continue: true, total_pages: 2, results: cards, params: { items: { view: 3 } } });
                state.front.push(component.items[component.items.length - 1]);
            } else {
                var empty = emptyResumeRow();
                component.emit('append', empty);
                state.front.push(empty);
            }
            state.resume = state.front[state.front.length - 1];
            state.resume.mlsLayoutKey = 'resume';
            state.resumeSignature = cards.map(cardIdentity).join('|');
        }
        if (component.mlsSlot === 'home') layoutHome(component, focus);
        else attachFront(component, state.front, focus);
        if (state.hero) state.hero.refresh(false);
        if (Lampa.Layer) Lampa.Layer.visible(component.scroll.render(true));
    }
    function decorateComponent(component, slot) {
        if (!component || !component.use || component.mlsDecorated) return component;
        component.mlsDecorated = true;
        $(component.html).addClass('mls-catalog-page');
        component.mlsSlot = slot;
        var featured = !!slot;
        component.use({
            onInstance: function (item, data) { styleContinue(item, data); },
            onAppend: function (item) {
                var state = component.mlsHome;
                if (!state || !component.mlsBuilt || item.mlsLayoutKey === 'hero' || item.data && item.data.mls_continue || item.html && $(item.html).hasClass('mls-home-row')) return;
                if (state.original.indexOf(item) < 0) state.original.push(item);
                clearTimeout(component.mlsLayoutTimer);
                component.mlsLayoutTimer = setTimeout(function () { if (!component.mlsDead) layoutHome(component, false); }, 0);
            },
            onBuild: function () { $(component.html).addClass('mls-catalog-page'); if (featured) { component.mlsBuilt = true; installHome(component, true); } },
            onStart: function () { if (featured && component.mlsBuilt) installHome(component, false); },
            onController: function (controller) {
                if (!featured) return;
                var toggle = controller.toggle;
                controller.toggle = function () {
                    toggle.call(this);
                    if (component.mlsHome && Lampa.Platform.screen('tv') && Lampa.Controller.enabled().name === 'content' && component.items[component.active]) component.items[component.active].toggle();
                };
            },
            onDestroy: function () {
                component.mlsDead = true;
                clearTimeout(component.mlsLayoutTimer);
                if (component.mlsHome) {
                    var state = component.mlsHome;
                    state.original.concat(state.front).forEach(function (item) { if (component.items.indexOf(item) < 0) item.destroy(); });
                }
                homeInstances = homeInstances.filter(function (entry) { return entry !== component; });
            }
        });
        if (featured) homeInstances.push(component);
        return component;
    }
    function registerHome() {
        ['main', 'category'].forEach(function (name) {
            var Original = Lampa.Component.get(name);
            if (!Original) return;
            Lampa.Component.add(name, function (object) { return decorateComponent(new Original(object), bannerSlot(name, object)); });
        });
        Lampa.Activity.all().forEach(function (entry) {
            var component = entry.activity && entry.activity.component;
            var name = entry.component || entry.object && entry.object.component;
            if (component && (name === 'main' || name === 'category')) {
                decorateComponent(component, bannerSlot(name, entry.object || entry));
                if (component.items) component.items.forEach(function (item) {
                    if (isContinueRow(item.data)) {
                        $(item.render(true)).addClass('mls-resume-row');
                        (item.items || []).forEach(function (card) { if (card.data) drawResumeCard(card, card.data); });
                    }
                });
                if (component.mlsSlot && component.items && component.items.length) { component.mlsBuilt = true; installHome(component, false); }
            }
        });
    }
    function syncHome(rebuild) {
        homeInstances.slice().forEach(function (component) {
            if (component.mlsDead) return;
            var active = component.items && component.items[component.active];
            var activeKey = active && active.mlsLayoutKey;
            var focusedCard = active && active.items && active.items[active.active];
            var focusedId = focusedCard && focusedCard.data && focusedCard.data.id;
            var restore = rebuild && activeKey && currentContent(component);
            if (rebuild) removeHome(component, true);
            installHome(component, false);
            var row = restore && component.items.filter(function (item) { return item.mlsLayoutKey === activeKey; })[0];
            if (row) {
                if (focusedId && row.items) row.items.some(function (card) {
                    if (card.data && card.data.id === focusedId) { row.last = card.render(true); return true; }
                    return false;
                });
                component.active = component.items.indexOf(row);
                row.toggle();
            }
        });
    }
    // The built-in player covers the home page and saves timecodes while a video is playing.
    function playerVisible() {
        var player = Lampa.Player;
        if (!player || !player.opened || !player.render || !player.opened()) return false;
        var node = $(player.render())[0];
        return !!node && document.body.contains(node);
    }
    function scheduleHomeSync() {
        clearTimeout(homeSyncTimer);
        homeSyncTimer = setTimeout(function () {
            homeSyncPending = playerVisible();
            if (homeSyncPending) return;
            homeInstances.slice().forEach(function (component) {
                var state = component.mlsHome;
                if (!state || !state.resume || component.mlsDead) return;
                var cards = continueCards(), signature = cards.map(cardIdentity).join('|');
                if (signature === state.resumeSignature) {
                    (state.resume.items || []).forEach(function (card) { if (card.emit) card.emit('update'); });
                    return;
                }
                var prior = component.items[component.active], old = state.resume;
                var focused = prior && prior.items && prior.items[prior.active], focusedKey = focused && focused.data && cardIdentity(focused.data);
                var restoreFocus = currentContent(component) && Lampa.Controller.own(old);
                var anchor = homeScrollAnchor(component);
                var oldNode = old.render(true);
                state.front.splice(state.front.indexOf(old), 1);
                component.items = component.items.filter(function (item) { return item !== old; });
                old.destroy();
                if (cards.length) {
                    component.emit('createAndAppend', { title: 'Продовжити перегляд', mls_continue: true, total_pages: 2, results: cards, params: { items: { view: 3 } } });
                    state.resume = component.items[component.items.length - 1];
                } else {
                    state.resume = emptyResumeRow();
                    component.emit('append', state.resume);
                }
                state.resume.mlsLayoutKey = 'resume';
                state.resumeSignature = signature;
                state.front.push(state.resume);
                var active = component.items.indexOf(prior === old ? state.resume : prior);
                if (active >= 0) component.active = active;
                if (anchor && anchor.node === oldNode) anchor.node = state.resume.render(true);
                layoutHome(component, false, anchor);
                if (restoreFocus && component.items.indexOf(state.resume) >= 0) {
                    (state.resume.items || []).some(function (card) { if (card.data && cardIdentity(card.data) === focusedKey) { state.resume.last = card.render(true); return true; } return false; });
                    if (Lampa.Platform.screen('tv')) state.resume.toggle();
                    else Lampa.Controller.toggle('content');
                    restoreHomeScroll(component, anchor);
                }
            });
        }, 180);
    }


    var visualObserver;
    var visualTimer;
    var playingTorrent;
    var semanticColors = { good: '#77df97', warning: '#f5d16e', bad: '#ff818c', orange: '#ffad68', info: '#78c5f5', genre: '#b39bea', neutral: '#adbacb' };
    var semanticFills = { good: '#249e61', warning: '#e69b0b', bad: '#bb3b51', orange: '#cb771e', info: '#2d81b2', genre: '#594296', neutral: '#4d5c70' };
    function buttonHash(button) { return Lampa.Utils.hash(button.clone().removeClass('focus').prop('outerHTML')); }
    function legacyActionKind(button) {
        var classes = button.attr('class') || '';
        var text = button.text().trim().toLowerCase();
        if (/view--trailer/.test(classes) || /трейлер|trailer/.test(text)) return 'trailer';
        if (/view--torrent/.test(classes) || /торент|торрент|torrent/.test(text)) return 'torrent';
        if (/view--online|button--online/.test(classes) || /онлайн|online/.test(text)) {
            return /(?:^|\W)(ua|uk)(?:\W|$)|україн|украин/.test(text + ' ' + (button.attr('data-subtitle') || '').toLowerCase()) || /view--online[-_]ua|view--bandera-online/.test(classes) ? 'online-ua' : 'online';
        }
        if (button.hasClass('button--play')) return 'play';
        return '';
    }
    function legacyActionIcon(kind) {
        var play = '<path d="M4 2l11 10L4 22z" fill="currentColor"/><path d="M5.8 2.8L20 10.9c1.2.7 1.2 1.5 0 2.2L5.8 21.2 15.6 12z" fill="currentColor" opacity=".6"/>';
        if (kind === 'online-ua') return '<path d="M4 2l11 10H4z" fill="#35a8ff"/><path d="M4 12h11L4 22z" fill="#ffdc49"/><path d="M6 3l14 8-5 1z" fill="#35a8ff"/><path d="M15 12l5 1-14 8z" fill="#ffdc49"/>';
        if (kind === 'torrent') return '<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M7 6h3v7c0 1.3.6 2 1.6 2 1.4 0 2.4-1.1 2.4-2.7V6h3v10h-3v-1.1c-.7 1-1.6 1.5-2.8 1.5-.6 0-1.2-.2-1.7-.6V20H7z" fill="#0b1d14"/>';
        if (kind === 'trailer') return '<rect x="1" y="4" width="22" height="16" rx="5" fill="currentColor"/><path d="M10 8v8l7-4z" fill="#251116"/>';
        return play;
    }
    // Older skin versions included their replacement SVG in Lampa's saved priority hash.
    // Reconstruct that hash on a detached clone; the live icon is never changed.
    var settledPriority = '';
    function migrateButtonPriority() {
        var prior = String(Lampa.Storage.get('full_btn_priority', '') || '');
        if (!prior || prior === settledPriority) return;
        $('.full-start__button').each(function () {
            var checked = prior + this.outerHTML;
            if (this._mlsPriorityChecked === checked) return;
            this._mlsPriorityChecked = checked;
            var button = $(this);
            var nativeHash = String(buttonHash(button));
            if (prior === nativeHash) { settledPriority = prior; return false; }
            var clone = button.clone();
            var icon = clone.find('svg').first();
            var kind = legacyActionKind(clone);
            if (!icon.length || !kind) return;
            var legacy = $('<svg viewBox="0 0 24 24" aria-hidden="true"></svg>').html(legacyActionIcon(kind));
            legacy.attr('data-mls-original-icon', icon.prop('outerHTML')).attr('data-mls-action', kind);
            icon.replaceWith(legacy);
            if (prior === String(buttonHash(clone))) {
                Lampa.Storage.set('full_btn_priority', nativeHash);
                return false;
            }
        });
    }
    function tone(node, value) {
        if (node.attr('data-mls-tone') === value && node[0].style.getPropertyValue('--mls-tone')) return;
        var color = semanticColors[value] || semanticColors.neutral;
        node.attr('data-mls-tone', value);
        node[0].style.setProperty('--mls-tone', color);
        node[0].style.setProperty('--mls-tone-soft', colorTint(color, .18));
        node[0].style.setProperty('--mls-tone-fill', semanticFills[value] || semanticFills.neutral);
        node[0].style.setProperty('--mls-tone-ink', contrastInk([semanticFills[value] || semanticFills.neutral]).color);
    }
    function numberFromLabel(text) {
        var match = String(text || '').match(/\d+(?:[.,]\d+)?/);
        return match ? metricNumber(match[0]) : null;
    }
    function infoTone(text) {
        return /наступ|следующ|next|дн[іияе]|days/i.test(text) ? 'orange' : /сезон|season|тривал|длитель|хв|min|год|час|quality|якість|качество|\d+:\d+/i.test(text) ? 'info' : /сері[йїя]|серии|episodes/i.test(text) ? 'good' : 'genre';
    }
    function compactDuration(area, card) {
        var enabled = setting('enabled', true);
        var owned = area.find('.mls-duration');
        var existing = area.find('span,div,a').filter(function () {
            return !this.children.length && !$(this).hasClass('mls-duration') && /тривалість|длительность|duration|^\d+:\d{2}(?::\d{2})?$/.test($(this).text().toLowerCase().trim());
        }).first();
        if (!enabled) {
            owned.remove();
            area.find('[data-mls-duration-original]').each(function () {
                var node = $(this);
                if (node.text() !== node.attr('data-mls-duration-original')) node.text(node.attr('data-mls-duration-original'));
                node.removeAttr('data-mls-duration-original');
            });
            return;
        }
        if (existing.length) owned.remove();
        var duration = releaseDuration(card);
        if (!duration.minutes) return;
        var node = existing.length ? existing : owned;
        if (!node.length) {
            node = $('<span class="mls-duration"></span>');
            area.append(node);
        }
        if (existing.length && !node.attr('data-mls-duration-original')) node.attr('data-mls-duration-original', node.text());
        var label = (duration.series ? 'Тривалість серії: ≈ ' : 'Тривалість фільму: ') + minuteLabel(duration.minutes * 60);
        if (node.text() !== label) node.text(label);
    }
    function infoGroup(text) {
        if (/наступ|следующ|next|дн[іияе]|days/i.test(text)) return 'next';
        if (/тривал|длитель|duration|\d+:\d+|\d+\s*(?:хв|min|год|час)/i.test(text)) return 'duration';
        if (/сезон|season/i.test(text)) return 'summary';
        return /сері[йїя]|серии|episodes/i.test(text) ? 'episodes' : 'summary';
    }
    function layoutMetadata(area) {
        // Keep every provider node and handler in place. Owned flex breaks arrange short rows.
        var present = {};
        area.find('[data-mls-info-chip]').each(function () {
            var node = $(this);
            var group = infoGroup(node.text());
            node.attr('data-mls-info-group', group);
            if (!node.closest('.hide,.hidden').length) present[group] = true;
        });
        var hasPrevious = false;
        ['episodes', 'next', 'duration', 'summary'].forEach(function (group) {
            var separator = area.children('.mls-info-break[data-mls-before="' + group + '"]');
            if (setting('enabled', true) && present[group] && hasPrevious) {
                if (!separator.length) area.append($('<span class="mls-info-break" aria-hidden="true"></span>').attr('data-mls-before', group));
            } else separator.remove();
            if (present[group]) hasPrevious = true;
        });
    }
    function styleMetadata() {
        $('.full-start__rate').each(function () { var node = $(this); tone(node, ratingTone(numberFromLabel(node.children().first().text()))); });
        $('.full-start__pg').each(function () { var node = $(this); tone(node, ageTone(node.text())); });
        $('.full-start__status').each(function () {
            var node = $(this);
            var root = node.closest('.full-start-new,.full-start')[0];
            tone(node, statusTone(root && root._mlsMovie && root._mlsMovie.status || node.text()));
        });
        // Some plugins wrap chips in several flex containers. Color only the leaves.
        $('.full-start-new__details,.full-start__tags,.full-start-new__tags').each(function () {
            var area = $(this);
            var root = area.closest('.full-start-new,.full-start')[0];
            var movie = root && root._mlsMovie;
            var context = setting('enabled', true) + ':' + releaseDuration(movie).minutes + ':';
            if (this._mlsMetadata === context + this.innerHTML) return;
            compactDuration(area, movie);
            area.find('div').filter(function () { return this.children.length > 0; }).attr('data-mls-info-wrap', 'true');
            area.find('[data-mls-info-chip]').filter(function () { return this.children.length > 0; }).removeAttr('data-mls-info-chip data-mls-tone');
            area.find('span,div,a').filter(function () {
                return this.children.length === 0 && !$(this).hasClass('full-start-new__split') && $(this).text().trim();
            }).each(function () {
                var node = $(this);
                node.attr('data-mls-info-chip', 'true');
                tone(node, infoTone(node.text()));
            });
            layoutMetadata(area);
            this._mlsMetadata = context + this.innerHTML;
        });
    }
    function readTorrent(node) {
        var data = node[0]._mlsTorrentData || {};
        var seeds = metricNumber(typeof data.Seeders !== 'undefined' ? data.Seeders : data.seeds);
        if (seeds === null) seeds = numberFromLabel(node.find('.torrent-item__seeds span').text());
        var bitrate = metricNumber(data.bitrate);
        if (bitrate === null || bitrate === 0) bitrate = numberFromLabel(node.find('.torrent-item__bitrate span').text());
        return { seeds: seeds, bitrate: bitrate, speedMbps: node[0]._mlsDownloadSpeedMbps };
    }
    function styleTorrent(node) {
        if (!node.length) return;
        var metrics = readTorrent(node);
        var levels = torrentTones(metrics);
        var signature = [levels.torrent, levels.bitrate, levels.measured, metrics.seeds].join(':');
        if (node[0]._mlsToneSignature === signature && node.attr('data-mls-torrent-tone') && !node.find('.torrent-item__bitrate:not([data-mls-tone]),.torrent-item__seeds:not([data-mls-tone])').length) return;
        node[0]._mlsToneSignature = signature;
        var color = semanticColors[levels.torrent];
        node.attr('data-mls-torrent-tone', levels.torrent).attr('data-mls-torrent-measured', levels.measured ? 'true' : 'false');
        node[0].style.setProperty('--mls-torrent-color', color);
        node[0].style.setProperty('--mls-torrent-soft', colorTint(color, .18));
        var bitrate = node.find('.torrent-item__bitrate');
        if (bitrate.length) tone(bitrate, levels.bitrate);
        var seeds = node.find('.torrent-item__seeds');
        if (seeds.length) tone(seeds, torrentTones({ seeds: metrics.seeds }).torrent);
    }
    function styleTrackers() {
        if (!setting('enabled', true)) {
            $('.mls-uk-tracker').each(function () { var parent = this.parentNode; parent.replaceChild(document.createTextNode(this.textContent), this); parent.normalize(); });
            $('.torrent-item__tracker').each(function () { this._mlsTrackerText = null; });
            return;
        }
        $('.torrent-item__tracker').each(function () {
            if (this._mlsTrackerText === this.textContent) return;
            this._mlsTrackerText = this.textContent;
            var walker = document.createTreeWalker(this, 4), nodes = [], node;
            while ((node = walker.nextNode())) if (!$(node.parentNode).closest('.mls-uk-tracker').length) nodes.push(node);
            nodes.forEach(function (text) {
                var pattern = /\b(?:toloka(?:\.to)?|mazepa(?:\.[a-z0-9-]+)*)\b/gi, match, offset = 0, fragment = document.createDocumentFragment();
                while ((match = pattern.exec(text.nodeValue))) {
                    fragment.appendChild(document.createTextNode(text.nodeValue.slice(offset, match.index)));
                    var label = document.createElement('span');
                    label.className = 'mls-uk-tracker';
                    label.textContent = match[0];
                    fragment.appendChild(label);
                    offset = pattern.lastIndex;
                }
                if (offset) { fragment.appendChild(document.createTextNode(text.nodeValue.slice(offset))); text.parentNode.replaceChild(fragment, text); }
            });
        });
    }
    function styleFiles() {
        $('.torrent-file').each(function () {
            var root = $(this), stored = this._mlsFileBadges;
            if (setting('enabled', true) && !stored) {
                var badges = root.find('.torrent-file__title .exe,.torrent-file__size');
                if (!badges.length) return;
                var group = $('<div class="mls-file-meta"></div>'), entries = [];
                badges.each(function () {
                    var anchor = document.createComment('mylampa-file-badge');
                    this.parentNode.insertBefore(anchor, this);
                    entries.push({ node: this, anchor: anchor });
                    group.append(this);
                });
                root.append(group);
                this._mlsFileBadges = { group: group, entries: entries };
            } else if (!setting('enabled', true) && stored) {
                stored.entries.forEach(function (entry) {
                    if (entry.anchor.parentNode) { entry.anchor.parentNode.insertBefore(entry.node, entry.anchor); entry.anchor.parentNode.removeChild(entry.anchor); }
                });
                stored.group.remove();
                delete this._mlsFileBadges;
            }
        });
    }
    function refreshVisuals() {
        if (!ready) return;
        // Our own duration labels and separators must not trigger another full DOM pass.
        if (visualObserver) visualObserver.disconnect();
        try {
            migrateButtonPriority();
            styleFiles();
            styleTrackers();
            styleMetadata();
            $('.torrent-item').each(function () { styleTorrent($(this)); });
        } finally {
            if (visualObserver) visualObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
        }
    }
    function scheduleVisuals() {
        if (visualTimer) return;
        visualTimer = setTimeout(function () { visualTimer = null; refreshVisuals(); }, 60);
    }
    function moveFullButtonRow(item, direction) {
        if (!setting('enabled', true)) return false;
        var root = $(item.render(true));
        var current = root.find('.full-start-new__buttons .selector.focus').first();
        if (!current.length) return false;
        var area = current.closest('.full-start-new__buttons');
        var from = current[0].getBoundingClientRect();
        var target;
        var rowGap = Infinity;
        var columnGap = Infinity;
        area.find('.selector').each(function () {
            if (this === current[0] || $(this).closest('.hide,.hidden,[aria-hidden="true"]').length) return;
            var rect = this.getBoundingClientRect();
            if (!rect.width || !rect.height || getComputedStyle(this).visibility === 'hidden') return;
            var gap = direction === 'down' ? rect.top - from.bottom : from.top - rect.bottom;
            if (gap < -2) return;
            var column = Math.abs(rect.left + rect.width / 2 - from.left - from.width / 2);
            if (gap < rowGap - 2 || Math.abs(gap - rowGap) <= 2 && column < columnGap) {
                target = this;
                rowGap = gap;
                columnGap = column;
            }
        });
        if (!target) return false;
        // Keep the native collection, focus events, remembered button and editor handlers.
        Lampa.Controller.collectionFocus(target, root);
        item.last = target;
        return true;
    }
    function installFullButtonNavigation(item) {
        if (!item || !item.use || !item.render || item.mlsButtonNavigation) return;
        if (!$(item.render(true)).is('.full-start-new')) return;
        item.mlsButtonNavigation = true;
        function wrap(controller) {
            if (!controller || controller.mlsButtonNavigation) return;
            controller.mlsButtonNavigation = true;
            ['up', 'down'].forEach(function (direction) {
                var original = controller[direction];
                controller[direction] = function () {
                    if (!moveFullButtonRow(item, direction) && original) return original.apply(this, arguments);
                };
            });
        }
        item.use({ onController: wrap });
        var active = Lampa.Controller.enabled().controller;
        if (active && active.link === item) wrap(active);
    }
    function initVisuals() {
        Lampa.Activity.all().forEach(function (entry) {
            var component = entry.activity && entry.activity.component;
            if (component && component.items) component.items.forEach(installFullButtonNavigation);
            var card = component && component.props && component.props.get && component.props.get('movie');
            if (card && component.render) {
                var root = $(component.render(true));
                root.find('.full-start-new,.full-start').add(root.filter('.full-start-new,.full-start')).each(function () { this._mlsMovie = card; });
            }
        });

        var relevant = '.full-start-new,.full-start,.torrent-item,.torrent-file,.torrent-serial';
        visualObserver = new MutationObserver(function (mutations) {
            if (visualTimer) return;
            for (var i = 0; i < mutations.length; i++) {
                var target = mutations[i].target.nodeType === 1 ? mutations[i].target : mutations[i].target.parentElement;
                if (target && target.closest(relevant)) { scheduleVisuals(); return; }
                for (var j = 0; j < mutations[i].addedNodes.length; j++) {
                    var node = mutations[i].addedNodes[j];
                    if (node.nodeType === 1 && (node.matches(relevant) || node.querySelector(relevant))) { scheduleVisuals(); return; }
                }
            }
        });
        visualObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
        Lampa.Listener.follow('full', function (event) {
            installFullButtonNavigation(event.item);
            var card = event.data && event.data.movie || event.props && event.props.get && event.props.get('movie') || event.object && event.object.card;
            var root = event.item && event.item.render ? $(event.item.render(true)) : $(event.render || event.body || []);
            root.find('.full-start-new,.full-start').add(root.filter('.full-start-new,.full-start')).each(function () { if (card) this._mlsMovie = card; });
            scheduleVisuals();
        });
        Lampa.Listener.follow('torrent', function (event) {
            if (!event.item) return;
            var node = $(event.item);
            if (!node.is('.torrent-item')) node = node.closest('.torrent-item');
            if (!node.length) return;
            if (event.element) node[0]._mlsTorrentData = event.element;
            if (event.type === 'onenter') playingTorrent = node;
            styleTorrent(node);
        });
        if (Lampa.PlayerInfo && Lampa.PlayerInfo.listener) Lampa.PlayerInfo.listener.follow('stat', function (event) {
            var stats = event.data && (event.data.Torrent || event.data);
            if (playingTorrent && stats && typeof stats.download_speed !== 'undefined') {
                var speed = metricNumber(stats.download_speed);
                playingTorrent[0]._mlsDownloadSpeedMbps = speed === null ? undefined : speed * 8 / 1000000;
                styleTorrent(playingTorrent);
            }
        });
        if (Lampa.Player && Lampa.Player.listener) Lampa.Player.listener.follow('destroy', function () {
            if (homeSyncPending) scheduleHomeSync();
            if (playingTorrent) { delete playingTorrent[0]._mlsDownloadSpeedMbps; styleTorrent(playingTorrent); playingTorrent = null; }
        });
        refreshVisuals();
    }

    function addSettings() {
        var paletteIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-mls-icon="palette"><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3l-.5-.6a1.4 1.4 0 0 1 1.1-2.3H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3Z"/><circle cx="7.5" cy="10" r=".8" fill="currentColor" stroke="none"/><circle cx="10" cy="6.8" r=".8" fill="currentColor" stroke="none"/><circle cx="14" cy="6.8" r=".8" fill="currentColor" stroke="none"/><circle cx="17" cy="9.5" r=".8" fill="currentColor" stroke="none"/></svg>';
        Lampa.SettingsApi.addComponent({ component: COMPONENT, name: 'MyLampa skin', icon: paletteIcon, after: 'interface' });
        // A template and params create a nested page without a folder in the root settings menu.
        Lampa.Template.add('settings_' + COMPONENT + '_banner', '<div></div>');
        Lampa.SettingsApi.addParam({ component: COMPONENT + '_banner', param: { type: 'title' }, field: { name: 'В центрі уваги — банер' } });
        function register(definition, component) {
            var param = { name: PREFIX + definition[0], type: definition[1], default: definition[2] };
            if (definition[4]) param.values = definition[4];
            Lampa.SettingsApi.addParam({
                component: component, param: param, field: { name: definition[3], description: definition[5] || '' },
                onChange: function () {
                    if (definition[0] === 'hero_settings') openBannerSettings();
                    else if (definition[0] === 'home_editor') openHomeEditor(true);
                    else if (definition[0] === 'theme_preview') openThemePreview();
                    else if (definition[0] === 'resume_restore') restoreResume();
                }
            });
        }
        // Resume visibility is managed in the home editor; retain its legacy default/reset value.
        definitions.forEach(function (definition) { if (definition[0] !== 'resume') register(definition, COMPONENT); });
        bannerDefinitions.forEach(function (definition) { register(definition, COMPONENT + '_banner'); });
        Lampa.SettingsApi.addParam({ component: COMPONENT, param: { type: 'title' }, field: { name: 'Верхня панель' } });
        Lampa.SettingsApi.addParam({ component: COMPONENT, param: { name: PREFIX + 'edit_buttons', type: 'button' }, field: { name: 'Налаштувати верхні кнопки', description: 'Пункти меню та плагінів, власні назви, іконки й порядок.' }, onChange: function () { openEditor(true); } });
        Lampa.SettingsApi.addParam({ component: COMPONENT, param: { name: PREFIX + 'reset_appearance', type: 'button' }, field: { name: 'Відновити оформлення', description: 'Повертає стандартну тему MyLampa, кольори, підсвітку, розмір карток, панелі та показ банерів і продовження. Верхні кнопки, порядок блоків, приховані картки й історія зберігаються. Потрібне підтвердження.' }, onChange: confirmAppearanceReset });
    }
    function markMobileMenu(modal) {
        if (modal) $(modal).each(function () { $(this).toggleClass('mls-menu-sheet', !!this.querySelector('.modal__body .menu__list .menu__item')); });
    }
    function addStyle() {
        var style = document.createElement('style');
        style.id = 'mylampa-skin-style';
        style.textContent = [
            'body.mls-enabled{background:#0c111b!important;color:#eef2fa;--mls-rail:4.5em;--mls-expanded:13.5em}',
            'body.mls-enabled .head{transition:transform .2s ease,opacity .2s ease}body.mls-enabled.mls-head-hidden .head{transform:translate3d(0,-100%,0)!important;opacity:0;pointer-events:none}body.mls-enabled.mls-card-header.mls-head-hidden .wrap__content{padding-top:0!important}body.mls-enabled.mls-card-header .activity--active [data-mls-card-scroll]{height:calc(var(--mls-card-height,100vh) - var(--mls-head-height,4em))!important}body.mls-enabled.mls-card-header.mls-head-hidden .activity--active [data-mls-card-scroll]{height:var(--mls-card-height,100vh)!important}',
            '@media(prefers-reduced-motion:reduce){body.mls-enabled .head{transition:none!important}}',
            'body.mls-enabled .background{opacity:.12!important}',
            'body.mls-enabled .head{background:#0c111b;border-bottom:1px solid #222c3d}',
            'body.mls-enabled .head__body{min-height:3.5em;padding:.45em 1.2em;gap:.6em}',
            'body.mls-enabled .head__title,body.mls-enabled .head__markers{display:none!important}',
            'body.mls-enabled .head__actions{flex:1;min-width:0;align-items:center;gap:.35em}',
            'body.mls-enabled .head__action.open--profile,body.mls-enabled .notice--icon,body.mls-enabled .full--screen{display:none!important}',
            'body.mls-enabled .head__action.open--settings,body.mls-enabled .head__action.open--search{display:flex!important;flex-shrink:0;border-radius:.7em;margin-left:.25em}',
            'body.mls-enabled .head__time{display:flex!important;align-items:center;gap:.55em;margin:0 0 0 .7em;flex-shrink:0}body.mls-enabled .head__time-date,body.mls-enabled .head__time-week{display:block!important;font-size:.72em;line-height:1.25;color:#c1cbda}',
            'body.mls-enabled .head__time-now{font-size:1.6em;font-weight:600;margin:0;color:#eef2fa;line-height:1}',
            'body.mls-enabled.mls-no-clock .head__time{display:none!important}',
            '.mls-top-nav{display:flex;align-items:center;flex:1;flex-wrap:wrap;min-width:0;gap:.4em}',
            'body.mls-enabled .mls-top-button{width:auto;min-width:2.6em;height:2.55em;padding:.45em .85em;border-radius:.65em;gap:.5em;margin:0;color:#b5c0d2;max-width:14em;background:transparent;flex-shrink:0;font-size:.9em}',
            '.mls-top-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:12em}',
            '.mls-top-icon{height:1.05em!important;width:1.05em!important;margin:0!important;flex-shrink:0}',
            '.mls-top-icon svg,.mls-top-icon img{width:100%!important;height:100%!important}',
            'body.mls-enabled .mls-top-button.mls-current{color:#edf3ff;background:#1b2a47;box-shadow:inset 0 -2px 0 var(--mls-accent)}',
            'body.mls-enabled .mls-top-button.focus,body.mls-enabled .mls-top-button.hover,body.mls-enabled .head__action.focus{background:var(--mls-accent)!important;color:#0c1630!important;box-shadow:0 0 0 2px var(--mls-accent)}',
            '.mls-top-button.mls-unavailable{opacity:.45}',
            'body.mls-enabled.mls-no-button-icons .mls-top-icon{display:none}',
            'body.mls-enabled .mls-promoted{display:none!important}',
            'body.mls-enabled .wrap__left,body.mls-enabled .wrap__content{padding-top:var(--mls-head-height,4em)!important}body.mls-enabled .wrap__left{width:var(--mls-rail)!important;margin-left:0!important;visibility:visible!important;transform:none!important;background:#0e1420;border-right:1px solid #222c3d}',
            'body.mls-enabled .wrap__left>.scroll{width:var(--mls-rail)!important;background:#0e1420}',
            'body.mls-enabled .wrap__content{width:calc(100% - var(--mls-rail))!important}body.mls-enabled .wrap__content .activitys,body.mls-enabled .wrap__content .activity{width:100%!important}',
            'body.mls-enabled .wrap__left .menu__text{display:none!important}',
            'body.mls-enabled .menu__list{padding:0 .4em}',
            'body.mls-enabled .menu__item{padding:.8em 1em;border-radius:.65em;color:#b5c0d2}',
            'body.mls-enabled .menu__ico{margin-right:0}',
            'body.mls-enabled .menu__split{margin:.8em 1.1em;width:2.2em}',
            'body.mls-enabled.menu--open .wrap__left>.scroll{width:var(--mls-expanded)!important;box-shadow:1em 0 3em rgba(0,0,0,.3)}',
            'body.mls-enabled.menu--open .wrap__left .menu__text{display:block!important}',
            'body.mls-enabled.menu--open .menu__ico{margin-right:1em}',
            'body.mls-enabled.menu--open .wrap__content{transform:translate3d(calc(var(--mls-expanded) - var(--mls-rail)),0,0)!important}',
            'body.mls-enabled.mls-wide-sidebar{--mls-rail:13.5em}',
            'body.mls-enabled.mls-wide-sidebar .wrap__left .menu__text{display:block!important}',
            'body.mls-enabled.mls-wide-sidebar .menu__ico{margin-right:1em}',
            'body.mls-enabled .menu__item.focus,body.mls-enabled .menu__item.hover,body.mls-enabled .menu__item.traverse{background:#1c2c47!important;color:#f3f6fd!important;box-shadow:inset 3px 0 0 var(--mls-accent)}',
            'body.mls-enabled .menu__item.focus .menu__ico>img,body.mls-enabled .menu__item.hover .menu__ico>img,body.mls-enabled .menu__item.traverse .menu__ico>img{-webkit-filter:var(--mls-menu-icon-filter,none)!important;filter:var(--mls-menu-icon-filter,none)!important}',
            // Native focus paint assumes a white menu background; inherit the theme's contrasting text instead.
            'body.mls-enabled .menu__item.focus .menu__ico svg,body.mls-enabled .menu__item.hover .menu__ico svg,body.mls-enabled .menu__item.traverse .menu__ico svg,body.mls-enabled .menu__item.focus .menu__ico [fill],body.mls-enabled .menu__item.hover .menu__ico [fill],body.mls-enabled .menu__item.traverse .menu__ico [fill]{fill:currentColor!important}',
            'body.mls-enabled .menu__item.focus .menu__ico [stroke],body.mls-enabled .menu__item.hover .menu__ico [stroke],body.mls-enabled .menu__item.traverse .menu__ico [stroke]{stroke:currentColor!important}',
            'body.mls-enabled .menu__item.focus .menu__ico [fill="none"],body.mls-enabled .menu__item.hover .menu__ico [fill="none"],body.mls-enabled .menu__item.traverse .menu__ico [fill="none"]{fill:none!important}',
            'body.mls-enabled .menu__item.focus .menu__ico [fill="transparent"],body.mls-enabled .menu__item.hover .menu__ico [fill="transparent"],body.mls-enabled .menu__item.traverse .menu__ico [fill="transparent"]{fill:transparent!important}',
            'body.mls-enabled .menu__item.focus .menu__ico [stroke="none"],body.mls-enabled .menu__item.hover .menu__ico [stroke="none"],body.mls-enabled .menu__item.traverse .menu__ico [stroke="none"]{stroke:none!important}',
            'body.mls-enabled .menu__item.focus .menu__ico [stroke="transparent"],body.mls-enabled .menu__item.hover .menu__ico [stroke="transparent"],body.mls-enabled .menu__item.traverse .menu__ico [stroke="transparent"]{stroke:transparent!important}',
            'body.mls-enabled .card__view,body.mls-enabled .card__img{border-radius:var(--mls-radius)!important}',
            'body.mls-enabled .card.focus .card__view{box-shadow:0 0 0 .13em var(--mls-accent)!important}',
            'body.mls-enabled .card.focus .card__view::after,body.mls-enabled .card.hover .card__view::after{border-color:var(--mls-accent)!important;border-radius:calc(var(--mls-radius) + .5em)!important}',
            'body.mls-enabled .settings-param.focus,body.mls-enabled .selectbox-item.focus{background:#1c2c47!important;box-shadow:inset 3px 0 0 var(--mls-accent);color:#f3f6fd}',
            'body.mls-enabled .settings__content,body.mls-enabled .selectbox__content{background:#141c2a!important}',

            'body.mls-enabled .card.focus .card__view,body.mls-enabled .card.hover .card__view{box-shadow:var(--mls-card-shadow)!important}body.mls-enabled .card.focus .card__view::after,body.mls-enabled .card.hover .card__view::after{border:0!important;box-shadow:none!important}',
            'body.mls-enabled .mls-top-button.mls-current{background:var(--mls-menu-soft);box-shadow:inset 0 -2px 0 var(--mls-menu-color)}',
            'body.mls-enabled .mls-top-button.focus,body.mls-enabled .mls-top-button.hover,body.mls-enabled .head__action.focus,body.mls-enabled .menu__item.focus,body.mls-enabled .menu__item.hover,body.mls-enabled .menu__item.traverse,body.mls-enabled .settings-param.focus,body.mls-enabled .selectbox-item.focus,body.mls-enabled .mls-hero-button.focus,body.mls-enabled .mls-hero-prev.focus,body.mls-enabled .mls-hero-next.focus{background:var(--mls-menu-bg)!important;color:var(--mls-menu-text)!important;box-shadow:var(--mls-menu-shadow)!important;border-color:var(--mls-menu-color)!important}',
            'body.mls-enabled[data-mls-menu-focus="stripe"] .mls-top-button.focus,body.mls-enabled[data-mls-menu-focus="stripe"] .mls-top-button.hover,body.mls-enabled[data-mls-menu-focus="stripe"] .head__action.focus,body.mls-enabled[data-mls-menu-focus="stripe"] .mls-hero-button.focus{box-shadow:inset 0 -3px 0 var(--mls-menu-color)!important}',

            'body.mls-enabled{--mls-good:#77df97;--mls-bad:#ff818c}',
            'body.mls-enabled .full-start__button.focus,body.mls-enabled .full-start__button.hover,body.mls-enabled .simple-button.focus,body.mls-enabled .filter__item.focus,body.mls-enabled .torrent-file.focus{background:var(--mls-menu-bg)!important;color:var(--mls-menu-text)!important;box-shadow:var(--mls-menu-shadow)!important;border-color:var(--mls-accent)!important}',
            'body.mls-enabled.mls-colored-buttons .full-start__button.view--torrent>svg{color:#71e59b!important}body.mls-enabled.mls-colored-buttons .full-start__button.view--trailer>svg{color:#ff514c!important}body.mls-enabled.mls-colored-buttons .full-start__button.button--book>svg{color:#f5d16e!important}',
            'body.mls-enabled.mls-colored-buttons .full-start__button.focus.view--torrent>svg,body.mls-enabled.mls-colored-buttons .full-start__button.focus.view--trailer>svg,body.mls-enabled.mls-colored-buttons .full-start__button.focus.button--book>svg,body.mls-enabled.mls-colored-buttons .full-start__button.hover.view--torrent>svg,body.mls-enabled.mls-colored-buttons .full-start__button.hover.view--trailer>svg,body.mls-enabled.mls-colored-buttons .full-start__button.hover.button--book>svg{background:#101725;border-radius:.2em;box-shadow:0 0 0 .18em #101725}',
            'body.mls-enabled.mls-colored-metadata .full-start__rate[data-mls-tone]{color:var(--mls-tone)!important;background:var(--mls-tone-soft)!important;border-color:var(--mls-tone)!important}',
            'body.mls-enabled.mls-colored-metadata .full-start__pg[data-mls-tone],body.mls-enabled.mls-colored-metadata .full-start__status[data-mls-tone],body.mls-enabled.mls-colored-metadata [data-mls-info-chip]{color:var(--mls-tone)!important;background:var(--mls-tone-soft)!important;border:1px solid var(--mls-tone)!important;border-radius:.3em;padding:.25em .55em;line-height:1.25}',
            'body.mls-enabled.mls-colored-metadata .full-start-new__details{display:flex;flex-wrap:wrap;gap:.4em;align-items:center}body.mls-enabled.mls-colored-metadata .full-start-new__details .full-start-new__split{display:none}',
            'body.mls-enabled .activity .explorer.layer--width,body.mls-enabled .activity .files.layer--width{width:100%!important}body.mls-enabled .explorer__files{min-width:0}body.mls-enabled .torrent-item__details{flex-wrap:wrap;row-gap:.45em}',
            'body.mls-enabled .torrent-item{border:1px solid #33435b;border-radius:var(--mls-radius);padding:1em;background:rgba(17,27,43,.7)}body.mls-enabled .torrent-item.focus::after{border-color:var(--mls-accent)!important;border-radius:calc(var(--mls-radius) + .5em)}',
            'body.mls-enabled.mls-torrent-colors .torrent-item[data-mls-torrent-tone]{border-color:var(--mls-torrent-color)!important;box-shadow:inset 0 0 0 1px var(--mls-torrent-soft),0 0 var(--mls-torrent-glow-size) var(--mls-torrent-soft)}body.mls-enabled.mls-torrent-colors .torrent-item[data-mls-torrent-tone].focus::after{border-color:var(--mls-torrent-color)!important}',
            // Nested file badges need their own ink/background; focus ink can be dark on bright themes.
            'body.mls-enabled .torrent-file__size,body.mls-enabled .torrent-file__title .exe,body.mls-enabled .mls-file-meta>.exe,body.mls-enabled .torrent-serial__size,body.mls-enabled .torrent-serial__exe{color:#f4f7fc!important;background:var(--mls-panel-solid,#141c2a)!important;border:1px solid rgba(255,255,255,.28);opacity:1!important;text-shadow:none!important}',
            'body.mls-enabled .torrent-file{gap:.7em;flex-wrap:wrap;padding:.85em 1em 1.65em}body.mls-enabled .torrent-file__title{flex:1;min-width:12em;padding:0;overflow-wrap:anywhere}body.mls-enabled .mls-file-meta,body.mls-enabled .torrent-serial__detail{display:flex;align-items:center;gap:.45em;flex-shrink:0;margin-left:auto;white-space:nowrap}body.mls-enabled .mls-file-meta>.exe,body.mls-enabled .torrent-file__size,body.mls-enabled .torrent-serial__size,body.mls-enabled .torrent-serial__exe{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;height:2em;padding:.2em .5em;margin:0;font-size:1.1em;line-height:1.2;font-variant-numeric:tabular-nums;border-radius:.4em;white-space:nowrap}body.mls-enabled .mls-file-meta>.exe,body.mls-enabled .torrent-serial__exe{width:4em;order:0}body.mls-enabled .torrent-file__size,body.mls-enabled .torrent-serial__size{width:6.7em;order:1}body.mls-enabled .torrent-serial__content{display:flex;align-items:center;gap:.8em;flex-wrap:wrap;min-width:0}body.mls-enabled .torrent-serial__body{float:none;flex:1;min-width:12em;max-width:none}body.mls-enabled .torrent-serial__detail{float:none;text-align:center;font-size:1em}body.mls-enabled .torrent-serial__clear{display:none}@media(max-width:600px){body.mls-enabled .torrent-file__title,body.mls-enabled .torrent-serial__body{flex-basis:100%;min-width:0}body.mls-enabled .torrent-serial__title{overflow-wrap:anywhere}}',
            // Lampa uses the episode row for single-file movies too.
            'body.mls-enabled .modal .torrent-files .torrent-serial{box-sizing:border-box;max-width:100%;min-width:0;flex-wrap:wrap;overflow:hidden}',
            'body.mls-enabled .modal .torrent-files .torrent-serial__img{display:block;max-width:36%;max-height:7em;margin-left:.75em;align-self:center;object-fit:contain;object-position:center}',
            'body.mls-enabled .modal .torrent-files .torrent-serial__content{box-sizing:border-box;flex:1 1 16em;min-width:0}body.mls-enabled .modal .torrent-files .torrent-serial__body{flex:1 1 12em;min-width:0}body.mls-enabled .modal .torrent-files .torrent-serial__title,body.mls-enabled .modal .torrent-files .torrent-serial__line{white-space:normal;word-wrap:break-word;overflow-wrap:anywhere}',
            'body.mls-enabled .modal .torrent-files .torrent-serial__detail{flex:0 1 auto;max-width:100%;min-width:0}body.mls-enabled .modal .torrent-files .torrent-serial .time-line{position:static;width:100%;flex:0 0 100%}',
            '@media(max-width:600px){body.mls-enabled .modal .torrent-files .torrent-serial__img{width:7em;height:4.25em;max-height:4.25em}body.mls-enabled .modal .torrent-files .torrent-serial__body{flex-basis:100%}}',
            'body.mls-enabled.mls-torrent-colors .torrent-item__bitrate[data-mls-tone]>span,body.mls-enabled.mls-torrent-colors .torrent-item__seeds[data-mls-tone]>span{color:var(--mls-tone)!important;background:var(--mls-tone-soft)!important;border:1px solid var(--mls-tone)!important;border-radius:.3em;padding:.1em .35em}',
            '.mls-home-row{display:none}body.mls-enabled .mls-home-row{display:block}',
            'body.mls-enabled .mls-main-page>.scroll>.scroll__content{padding-top:0}',
            'body.mls-enabled .mls-hero{touch-action:pan-y pinch-zoom;position:relative;min-height:14.1em;overflow:hidden;margin-bottom:.6em;background:#0c111b}',
            '.mls-hero-image{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 32%}',
            '.mls-hero-shade{position:absolute;inset:0;background:linear-gradient(90deg,#0c111b 0%,rgba(12,17,27,.95) 22%,rgba(12,17,27,.64) 45%,rgba(12,17,27,.08) 78%),linear-gradient(0deg,#0c111b 0%,transparent 48%)}',
            '.mls-hero-content{position:relative;z-index:1;padding:1.1em 1.5em 1.1em;max-width:34em}',
            '.mls-hero-eyebrow{font-size:.6em;text-transform:uppercase;letter-spacing:.22em;color:#becbe0;margin-bottom:.6em;font-weight:600}',
            '.mls-hero-title{font-size:2em;min-height:2.06em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:650;line-height:1.03;letter-spacing:-.035em;margin:0 0 .32em;max-width:14em;text-shadow:0 2px 20px rgba(0,0,0,.4)}',
            '.mls-hero-meta{font-size:.7em;line-height:1.25;min-height:1.25em;color:#becbe0;margin-bottom:.6em}',
            '.mls-hero-description{font-size:.78em;line-height:1.35;min-height:2.7em;color:#d1d9e6;max-width:30em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:1em}',
            '.mls-hero-actions{display:flex;gap:.7em;align-items:center}',
            '.mls-hero-button{display:flex;align-items:center;justify-content:center;gap:.5em;min-height:2.75em;padding:.65em 1.2em;border:1px solid #3b4658;border-radius:.75em;background:rgba(21,29,43,.72);font-size:.8em;font-weight:600;color:#f0f5fd;cursor:pointer}',
            '.mls-hero-button svg{width:1.2em;height:1.2em;flex-shrink:0}',
            '.mls-hero-play{background:var(--mls-accent);color:#101827;border-color:var(--mls-accent);box-shadow:0 6px 24px rgba(73,124,237,.24)}',
            '.mls-hero-button.focus,.mls-hero-prev.focus,.mls-hero-next.focus{box-shadow:0 0 0 3px #fff;background:var(--mls-accent);color:#101827;border-color:var(--mls-accent)}',
            '.mls-hero-pagination{position:absolute;z-index:2;right:1.5em;bottom:1.4em;display:flex;align-items:center;gap:.7em;color:#c6d0df;font-size:.75em}',
            '.mls-hero-prev,.mls-hero-next{display:flex;align-items:center;justify-content:center;width:2em;height:2em;border-radius:50%;background:#111b2bc4;border:1px solid #3b4658;font-size:1.3em;cursor:pointer}',
            '.mls-hero-loading .mls-hero-book,.mls-hero-error .mls-hero-book{display:none}.mls-image-missing{opacity:.15!important}',
            'body.mls-enabled .mls-main-page .items-line{padding-bottom:1.6em}body.mls-enabled .mls-main-page .items-line__head{margin-bottom:.7em}body.mls-enabled .mls-main-page .items-line__title{font-size:1.15em;font-weight:600}',
            'body.mls-enabled .mls-catalog-page .card{font-size:calc(1em * var(--mls-card-scale,1))}@media(min-width:767px){body.mls-enabled.size--bigger .mls-catalog-page .card{font-size:calc(1.14em * var(--mls-card-scale,1))}}',
            'body.mls-enabled .mls-resume-row{padding-bottom:1.1em!important}body.mls-enabled .mls-resume-row .items-line__head{margin-bottom:.55em}body.mls-enabled .mls-resume-row .items-line__title{font-size:1.15em;font-weight:600}body.mls-enabled .mls-resume-row .items-line__more{font-size:.75em;color:#bac6d9}',
            'body.mls-enabled .mls-resume-row .card{width:30em!important;max-width:calc(100vw - var(--mls-rail) - 3em);margin-right:.7em}body.mls-enabled .mls-resume-card .card__view{height:7em;padding:0!important;margin-bottom:0;position:relative;background:#162234;border:1px solid #28384b}',
            'body.mls-enabled .mls-resume-card>:not(.card__view),body.mls-enabled .mls-resume-card .card__img,body.mls-enabled .mls-resume-card>.card__title,body.mls-enabled .mls-resume-card>.card__age,body.mls-enabled .mls-resume-card .card-watched,body.mls-enabled .mls-resume-card .card__icons{display:none!important}',
            '.mls-resume-cover,.mls-resume-overlay,.mls-resume-progress{display:none}body.mls-enabled .mls-resume-cover{display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:var(--mls-radius)}',
            'body.mls-enabled .mls-resume-overlay{display:flex;position:absolute;inset:0;align-items:flex-end;padding:1.3em .75em 1em;gap:.6em;border-radius:var(--mls-radius);z-index:1}',
            'body.mls-enabled .mls-resume-card .card__type{left:auto;right:.45em;top:.35em;font-size:.5em;padding:.35em .45em;height:auto;width:auto;border-radius:.2em}body.mls-enabled .mls-resume-card .card__vote{display:none!important}', '.mls-resume-play{border-radius:50%;width:1.55em;height:1.55em;background:#f4f7fb;color:#111b2b;display:flex;align-items:center;justify-content:center;flex-shrink:0}.mls-resume-play svg{width:1.1em;height:1.1em}',
            '.mls-resume-text{min-width:0;flex:1}.mls-resume-title{font-size:.9em;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mls-resume-episode{font-size:.65em;margin-top:.25em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mls-resume-time{font-size:.62em;white-space:nowrap;padding-bottom:.1em}',
            'body.mls-enabled .mls-resume-progress{display:block!important;position:absolute;bottom:.45em;left:.6em;right:.6em;height:.18em;background:#334157;border-radius:1em;z-index:3;margin:0!important}body.mls-enabled .mls-resume-progress>div{height:100%;background:var(--mls-accent);border-radius:1em}',
            'body.mls-enabled .mls-resume-row .card__view>.release-badges{top:.35em!important;left:.45em;right:.4em;flex-direction:row;flex-wrap:wrap;gap:.15em}body.mls-enabled .mls-resume-row .release-badges__badge{font-size:.5em;padding:.3em .4em}',
            'body.mls-enabled .mls-resume-empty{padding:.6em 1.5em 1.4em}.mls-resume-empty h2{font-size:1.15em;margin:0 0 .6em;font-weight:600}.mls-resume-empty-body{display:flex;align-items:center;gap:1em;padding:1em 1.1em;background:linear-gradient(110deg,#18263c,#101927);border:1px solid #29394e;border-radius:var(--mls-radius)}.mls-resume-empty-body strong{font-size:.85em}.mls-resume-empty-body p{font-size:.65em;color:#aab9cc;margin:.3em 0 0}.mls-resume-empty-icon{color:var(--mls-accent);width:2.2em;height:2.2em}.mls-resume-empty-icon svg{width:100%;height:100%}.mls-resume-catalog{margin-left:auto;white-space:nowrap}',
            '@media(max-width:900px){body.mls-enabled .mls-hero{min-height:17em}.mls-hero-content{max-width:25em}.mls-hero-title{font-size:2em}body.mls-enabled .mls-resume-row .card{width:30em!important}}',
            '@media(max-width:620px){body.mls-enabled .mls-hero{min-height:21em}.mls-hero-image{object-position:65% center}.mls-hero-shade{background:linear-gradient(0deg,#0c111b 0%,rgba(12,17,27,.75) 50%,rgba(12,17,27,.08) 100%)}.mls-hero-content{padding:7em 1em 2em}.mls-hero-title{font-size:1.8em}.mls-hero-actions{gap:.4em}.mls-hero-button{font-size:.68em;padding:.65em .85em}.mls-hero-pagination{bottom:.65em;right:1em}body.mls-enabled .mls-resume-row .card{width:calc(100vw - var(--mls-rail) - 3em)!important}.mls-resume-empty-body{flex-wrap:wrap}.mls-resume-catalog{margin-left:0}.mls-resume-empty-body p{max-width:24em}body.mls-enabled .head__time{margin-left:0}.head__time-date{white-space:nowrap}}',
            '@media(max-width:900px){body.mls-enabled .mls-top-button{padding:.45em .6em;max-width:11em}}',
            '@media(max-width:620px){body.mls-enabled{--mls-rail:3.7em}body.mls-enabled .menu__item{padding:.8em .7em}body.mls-enabled.mls-wide-sidebar{--mls-rail:10em}}',
            '@media(max-width:767px){',
            'body.mls-enabled .modal.mls-menu-sheet .modal__content{position:absolute;left:0;right:0;bottom:0;width:100%;max-width:30rem;box-sizing:border-box;padding:0;border-radius:20px 20px 0 0!important;border-bottom:0;background:var(--mls-window-panel)!important}',
            'body.mls-enabled .mls-menu-sheet .modal__head{margin:0;padding:16px 20px 13px;border-bottom:1px solid var(--mls-line)}body.mls-enabled .mls-menu-sheet.modal--empty-title .modal__head{display:none}body.mls-enabled .mls-menu-sheet .modal__title{font-size:21px;font-weight:600;line-height:1.25}',
            'body.mls-enabled .mls-menu-sheet .modal__body>.scroll{max-height:calc(82vh - 60px);max-height:calc(82dvh - 60px);overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain;-webkit-mask-image:none;mask-image:none}',
            'body.mls-enabled .mls-menu-sheet .modal__body>.scroll>.scroll__content{max-height:none!important;padding:8px 12px 12px;padding-bottom:calc(12px + env(safe-area-inset-bottom))}body.mls-enabled .mls-menu-sheet .menu__list{padding:0;list-style:none}',
            'body.mls-enabled .mls-menu-sheet .menu__item{box-sizing:border-box;min-height:46px;margin:0;padding:6px 8px}body.mls-enabled .mls-menu-sheet .menu__item+.menu__item{margin-top:2px}',
            'body.mls-enabled .mls-menu-sheet .menu__ico{box-sizing:border-box;flex:0 0 32px;width:32px;height:32px;align-items:center;justify-content:center;margin:0 12px 0 0;border-radius:9px;background:rgba(127,127,127,.14)}body.mls-enabled .mls-menu-sheet .menu__ico>svg,body.mls-enabled .mls-menu-sheet .menu__ico>img{display:block;width:19px;height:19px;object-fit:contain}',
            'body.mls-enabled .mls-menu-sheet .menu__text{min-width:0;margin:0;font-size:16px;font-weight:500;line-height:1.3;white-space:normal;overflow-wrap:break-word}body.mls-enabled .mls-menu-sheet .menu__split{width:auto;height:0;margin:8px;border:0;border-top:1px solid var(--mls-line)}',
            '}',
            '@media(max-width:900px){body.mls-enabled .head{font-size:clamp(14px,var(--mls-native-size,16px),18px)}body.mls-enabled .head__body{position:relative;display:flex!important;flex-wrap:nowrap!important;align-items:center;gap:.4em;min-height:6.8em;padding:.45em .65em 3.5em!important}body.mls-enabled .head__backward,body.mls-enabled .head__menu-icon{display:none!important}body.mls-enabled .head__logo-icon{display:block!important;width:2.4em;margin:0;order:0}body.mls-enabled .head__time{order:1;gap:.35em;margin:0 .15em!important;min-width:0}body.mls-enabled .head__time-now{font-size:1.3em}body.mls-enabled .head__time-date,body.mls-enabled .head__time-week{font-size:.64em;white-space:nowrap}body.mls-enabled .head__actions{order:2;flex:1;min-width:0;justify-content:flex-end;flex-wrap:nowrap;gap:.2em}body.mls-enabled .head__actions>.head__action{flex:0 0 auto;width:2.7em;height:2.7em;min-width:40px;min-height:40px;margin:0!important}body.mls-enabled .mls-top-nav{position:absolute;left:.65em;right:.65em;bottom:.4em;width:auto;flex-wrap:nowrap;gap:.3em;overflow-x:auto;overflow-y:hidden;touch-action:pan-x;overscroll-behavior-x:contain;scrollbar-width:none;padding:.15em 0}body.mls-enabled .mls-top-nav::-webkit-scrollbar{display:none}body.mls-enabled .mls-top-button{flex:0 0 auto;max-width:none;font-size:.92em;height:2.85em;min-height:40px;padding:.35em .5em;gap:.35em}body.mls-enabled .mls-top-icon{height:1em!important;width:1em!important}}',
            // Keep Lampa's native menu controller and logo handler; only hide the idle rail.
            'body.mls-enabled.mls-hidden-sidebar{--mls-rail:0em}body.mls-enabled.mls-hidden-sidebar .wrap__left{width:0!important;border-right:0;pointer-events:none;visibility:hidden!important;transform:translate3d(calc(0px - var(--mls-expanded)),0,0)!important}body.mls-enabled.mls-hidden-sidebar .wrap__left>.scroll{width:var(--mls-expanded)!important}body.mls-enabled.mls-hidden-sidebar .head__logo-icon{cursor:pointer}',
            'body.mls-enabled.mls-hidden-sidebar.menu--open .wrap__left{pointer-events:auto;visibility:visible!important;transform:none!important}body.mls-enabled.mls-hidden-sidebar.menu--open .wrap__left>.scroll{border-right:1px solid var(--mls-line)}',
            'body.mls-enabled{background:var(--mls-backdrop)!important}body.mls-enabled .background{opacity:var(--mls-image-opacity)!important}body.mls-enabled .head{background:var(--mls-panel)!important;border-color:var(--mls-line);backdrop-filter:var(--mls-backdrop-filter);-webkit-backdrop-filter:var(--mls-backdrop-filter)}',
            'body.mls-enabled .wrap__left{background:transparent!important;border-color:var(--mls-line)}body.mls-enabled .wrap__left>.scroll{background:var(--mls-panel)!important;backdrop-filter:var(--mls-backdrop-filter);-webkit-backdrop-filter:var(--mls-backdrop-filter)}',
            'body.mls-enabled .settings,body.mls-enabled .selectbox,body.mls-enabled .modal{background:rgba(0,0,0,var(--mls-overlay))!important}body.mls-enabled .settings__content,body.mls-enabled .settings-input__content,body.mls-enabled .selectbox__content,body.mls-enabled .modal__content{background:var(--mls-panel)!important;border:1px solid var(--mls-line);border-radius:var(--mls-panel-radius)!important;backdrop-filter:var(--mls-backdrop-filter);-webkit-backdrop-filter:var(--mls-backdrop-filter);box-shadow:0 .6em 2em rgba(0,0,0,.35)}',
            'body.mls-enabled .menu__item,body.mls-enabled .settings-folder,body.mls-enabled .settings-param,body.mls-enabled .selectbox-item,body.mls-enabled .full-start__button,body.mls-enabled .simple-button,body.mls-enabled .mls-top-button,body.mls-enabled .head__action,body.mls-enabled .mls-hero-button{border-radius:var(--mls-button-radius)!important;transition:box-shadow .16s ease}body.mls-enabled .settings-folder.focus{background:var(--mls-menu-bg)!important;color:var(--mls-menu-text)!important;box-shadow:var(--mls-menu-shadow)!important}',
            'body.mls-enabled .card__view{transition:transform .16s ease,box-shadow .16s ease}body.mls-enabled .card.focus .card__view,body.mls-enabled .card.hover .card__view{transform:var(--mls-focus-transform)}',
            'body.mls-enabled .mls-hero{background:var(--mls-base)}body.mls-enabled .mls-hero-shade{background:linear-gradient(90deg,var(--mls-base) 0%,var(--mls-shade-start) 22%,var(--mls-shade-middle) 45%,transparent 78%),linear-gradient(0deg,var(--mls-base),transparent 48%)}body.mls-enabled .mls-hero-play{color:var(--mls-accent-text);box-shadow:var(--mls-play-shadow)}',
            'body.mls-enabled .mls-resume-card .card__view,body.mls-enabled .torrent-item{background:var(--mls-panel);border-color:var(--mls-line)}body.mls-enabled .mls-resume-empty-body{background:var(--mls-panel);border-color:var(--mls-line)}body.mls-enabled .menu__split{background:var(--mls-line)}',
            '@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){body.mls-enabled .head,body.mls-enabled .wrap__left>.scroll,body.mls-enabled .settings__content,body.mls-enabled .selectbox__content,body.mls-enabled .modal__content{background:var(--mls-panel-solid)!important}}',
            '@media(prefers-reduced-motion:reduce){body.mls-enabled .card__view,body.mls-enabled .menu__item,body.mls-enabled .mls-top-button{transition:none!important}body.mls-enabled .card.focus .card__view,body.mls-enabled .card.hover .card__view{transform:none!important}}',
            '@media(max-width:620px){body.mls-enabled .mls-hero-shade{background:linear-gradient(0deg,var(--mls-base),var(--mls-shade-start) 50%,transparent)}body.mls-enabled .head,body.mls-enabled .wrap__left>.scroll{backdrop-filter:none;-webkit-backdrop-filter:none}}',
            'body.mls-enabled .full-start-new__rate-line{font-size:.85em;flex-wrap:wrap;gap:.35em;margin-bottom:.55em!important}body.mls-enabled .full-start-new__rate-line>*{margin:0!important}body.mls-enabled .full-start-new__rate-line .full-start__pg,body.mls-enabled .full-start-new__rate-line .full-start__status{font-size:1em;line-height:1.2;padding:.18em .45em}',
            'body.mls-enabled .full-start-new__details{font-size:.88em!important;margin:0 0 .75em!important;min-height:0;gap:.32em;align-items:center}body.mls-enabled .full-start-new__details [data-mls-info-wrap]{display:contents!important}body.mls-enabled .full-start-new__details .full-start-new__split{display:none!important}',
            'body.mls-enabled [data-mls-info-chip]{font-size:1em!important;padding:.18em .45em!important;line-height:1.2!important;margin:0!important;border-radius:.25em!important;max-width:100%;white-space:normal!important;display:inline-block!important}body.mls-enabled .mls-duration{background:rgba(120,197,245,.14);border:1px solid rgba(120,197,245,.45);color:#d9edf8}',
            'body.mls-enabled .full-start-new__details,body.mls-enabled .full-start__tags,body.mls-enabled .full-start-new__tags{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;column-gap:.32em;row-gap:.18em;align-items:center}body.mls-enabled [data-mls-info-chip]{order:40}body.mls-enabled [data-mls-info-group="episodes"]{order:10}body.mls-enabled [data-mls-info-group="next"]{order:20}body.mls-enabled [data-mls-info-group="duration"]{order:30}',
            '.mls-info-break{display:none}body.mls-enabled .mls-info-break{display:block!important;flex-basis:100%;width:0;height:0;min-height:0;padding:0!important;margin:0!important;border:0!important}body.mls-enabled .mls-info-break[data-mls-before="next"]{order:19}body.mls-enabled .mls-info-break[data-mls-before="duration"]{order:29}body.mls-enabled .mls-info-break[data-mls-before="summary"]{order:39}',
            'body.mls-enabled.mls-colored-metadata .full-start__pg[data-mls-tone],body.mls-enabled.mls-colored-metadata .full-start__status[data-mls-tone],body.mls-enabled.mls-colored-metadata [data-mls-info-chip]{color:var(--mls-tone-ink)!important;background:var(--mls-tone-fill)!important;border-color:transparent!important}',
            '@supports not (display:contents){body.mls-enabled .full-start-new__details [data-mls-info-wrap]{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;gap:.32em!important;margin:0!important}}',
            // Readable surfaces retain the selected theme's hue without letting bright artwork wash out text.
            'body.mls-enabled{--mls-ink:#f3f6fd;--mls-muted:#c5cfdf}body.mls-enabled .wrap__left>.scroll{background:var(--mls-menu-panel)!important}',
            'body.mls-enabled .settings__content,body.mls-enabled .settings-input__content,body.mls-enabled .selectbox__content,body.mls-enabled .modal__content{background:var(--mls-window-panel)!important;color:var(--mls-ink)}',
            'body.mls-enabled .settings-param,body.mls-enabled .settings-folder,body.mls-enabled .selectbox-item{color:var(--mls-ink)}body.mls-enabled .settings-param__descr,body.mls-enabled .selectbox-item__subtitle,body.mls-enabled .settings-param-title>span{color:var(--mls-muted);opacity:1!important}body.mls-enabled .settings-param.focus .settings-param__descr,body.mls-enabled .selectbox-item.focus .selectbox-item__subtitle{color:inherit!important;opacity:1!important}',
            'body.mls-enabled .settings-input__input{color:var(--mls-ink)!important;background:var(--mls-panel-solid)!important;border-color:var(--mls-line)!important}',
            'body.mls-enabled .search{background:var(--mls-window-panel)!important;color:var(--mls-ink)}body.mls-enabled .search__input{color:var(--mls-ink)}body.mls-enabled .search-history-key,body.mls-enabled .search-source,body.mls-enabled .simple-keyboard .hg-button{background:var(--mls-panel-solid)!important;color:var(--mls-ink)!important;border:1px solid var(--mls-line)}',
            'body.mls-enabled .search-history-empty,body.mls-enabled .search-looking__text{color:var(--mls-muted);opacity:1}body.mls-enabled .search-source{opacity:1!important}body.mls-enabled .search-source.active:not(.focus){border-color:var(--mls-accent);box-shadow:inset 0 -2px 0 var(--mls-accent)}body.mls-enabled .simple-keyboard-input{color:var(--mls-ink)!important}body.mls-enabled .simple-keyboard-input::placeholder{color:var(--mls-muted)!important;opacity:1}',
            'body.mls-enabled .search-history-key.focus,body.mls-enabled .search-source.focus,body.mls-enabled .simple-keyboard .hg-button.focus,body.mls-enabled .simple-keyboard .hg-button:active,body.mls-enabled .filter__item.focus,body.mls-enabled .torrent-serial.focus{background:var(--mls-menu-bg)!important;color:var(--mls-menu-text)!important;box-shadow:var(--mls-menu-shadow)!important}',
            'body.mls-enabled .torrent-item,body.mls-enabled .torrent-file,body.mls-enabled .torrent-serial{background:var(--mls-window-panel)!important;color:var(--mls-ink)}body.mls-enabled .torrent-item__title,body.mls-enabled .torrent-file__title,body.mls-enabled .torrent-serial__title{color:inherit;opacity:1}body.mls-enabled .torrent-item__date,body.mls-enabled .torrent-item__tracker,body.mls-enabled .torrent-item__stat{color:var(--mls-muted);opacity:1}',
            'body.mls-enabled .torrent-item__tracker .mls-uk-tracker{color:#80cfff!important;font-weight:600}',
            'body.mls-enabled .torrent-item__size,body.mls-enabled .torrent-item__ffprobe>div{color:var(--mls-ink)!important;background:var(--mls-panel-solid)!important;opacity:1!important;border:1px solid rgba(255,255,255,.28)}body.mls-enabled .torrent-item__seeds,body.mls-enabled .torrent-item__grabs,body.mls-enabled .torrent-item__bitrate{color:var(--mls-muted);opacity:1}',
            'body.mls-enabled.mls-torrent-colors .torrent-item__seeds[data-mls-tone]>span,body.mls-enabled.mls-torrent-colors .torrent-item__bitrate[data-mls-tone]>span,body.mls-enabled.mls-colored-metadata .full-start__rate[data-mls-tone]{background:#101725!important}',
            'body.mls-enabled .full-start-new__head,body.mls-enabled .full-start-new__description,body.mls-enabled .full-start-new__tagline,body.mls-enabled .full-start__description{color:var(--mls-ink);opacity:1;text-shadow:0 1px 3px #000}',
            'body.mls-enabled .full-descr__text,body.mls-enabled .full-descr__info-body,body.mls-enabled .full-review__text{color:var(--mls-ink);opacity:1;text-shadow:0 1px 3px #000}body.mls-enabled .full-descr__info-name,body.mls-enabled .full-review__footer{color:var(--mls-muted);opacity:1;text-shadow:0 1px 3px #000}',
            'body.mls-enabled .full-start__button:not(.focus):not(.hover),body.mls-enabled .simple-button:not(.focus){background:var(--mls-window-panel)!important;color:var(--mls-ink)}body.mls-enabled .mls-hero-content{background:linear-gradient(90deg,rgba(6,11,19,.83),rgba(6,11,19,.72) 80%,transparent);border-radius:var(--mls-panel-radius)}body.mls-enabled .mls-hero-pagination{background:rgba(6,11,19,.9);border-radius:1.5em;padding:.25em .5em}body.mls-enabled .mls-hero-description,body.mls-enabled .mls-hero-meta,body.mls-enabled .mls-hero-eyebrow{color:#e1e8f4}',
            // The ellipsis needs overflow:hidden, which cuts a text shadow into a box. Use a soft plate instead.
            'body.mls-enabled .mls-resume-overlay{color:#fff}.mls-resume-text,.mls-resume-time{background:rgba(8,12,20,.62);text-shadow:none}.mls-resume-text{flex:0 1 auto;padding:.25em .6em .3em;border-radius:.5em}.mls-resume-title,.mls-resume-episode{line-height:1.3}.mls-resume-episode{margin-top:.1em}.mls-resume-play{box-shadow:0 .1em .5em rgba(0,0,0,.45);margin-bottom:.5em}.mls-resume-time:empty{display:none}.mls-resume-time{max-width:14em;margin-left:auto;flex-shrink:0;white-space:normal;text-align:right;line-height:1.3;padding:.3em .6em;border-radius:.6em}',
            '.mls-theme-previews{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1em;padding:.6em}.mls-theme-preview{min-width:0;padding:.6em;border:2px solid transparent;border-radius:.7em;background:var(--mls-panel-solid);color:#f3f6fd;cursor:pointer}.mls-theme-preview.focus{border-color:var(--mls-accent);box-shadow:0 0 0 2px #fff}.mls-theme-preview strong{display:block;margin:.65em 0 .3em}.mls-preview-apply{font-size:.75em;line-height:1.3;color:#c5cfdf}.mls-preview-scene{background:var(--preview-base);padding:.7em;border-radius:var(--preview-radius);border:1px solid #ffffff35;min-height:7.5em}.mls-preview-menu{display:flex;gap:.5em;flex-wrap:wrap;background:var(--preview-panel);padding:.3em;border-radius:var(--preview-radius);font-size:.55em;color:#fff}.mls-preview-menu span:first-child{background:var(--preview-focus);color:var(--preview-ink);padding:.2em .4em;border-radius:var(--preview-radius)}.mls-preview-posters{display:flex;gap:.6em;margin:.9em .2em .2em}.mls-preview-posters i{display:block;flex:1;aspect-ratio:2/3;background:linear-gradient(140deg,#44566e,#15202f);border-radius:var(--preview-radius)}.mls-preview-posters i:first-child{border:2px solid var(--preview-accent);box-shadow:var(--preview-glow)}.mls-preview-posters i:nth-child(2){background:linear-gradient(140deg,#704856,#231724)}.mls-preview-posters i:nth-child(3){background:linear-gradient(140deg,#497062,#142923)}@media(max-width:900px){.mls-theme-previews{grid-template-columns:repeat(2,minmax(0,1fr));gap:.7em}}',
            // Animating a wide shadow repaints the card on every frame. On a TV the focus appears at once.
            'body.mls-enabled.mls-tv .card__view{transition:transform .16s ease}body.mls-enabled.mls-tv .menu__item,body.mls-enabled.mls-tv .settings-folder,body.mls-enabled.mls-tv .settings-param,body.mls-enabled.mls-tv .selectbox-item,body.mls-enabled.mls-tv .simple-button,body.mls-enabled.mls-tv .mls-top-button,body.mls-enabled.mls-tv .head__action,body.mls-enabled.mls-tv .mls-hero-button{transition:none}',
            // Keep a visible focus outline in the lightweight mode; only expensive decorative effects are removed.
            // Button editors may reveal actions via animation fill/end events. Keep that lifecycle intact.
            'body.mls-enabled.mls-lightweight .head,body.mls-enabled.mls-lightweight .wrap__left>.scroll,body.mls-enabled.mls-lightweight .settings__content,body.mls-enabled.mls-lightweight .selectbox__content,body.mls-enabled.mls-lightweight .modal__content{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}body.mls-enabled.mls-lightweight .card__view,body.mls-enabled.mls-lightweight .head,body.mls-enabled.mls-lightweight .menu__item,body.mls-enabled.mls-lightweight .settings-param,body.mls-enabled.mls-lightweight .selectbox-item,body.mls-enabled.mls-lightweight .mls-top-button,body.mls-enabled.mls-lightweight .mls-hero-button{transition:none!important;animation:none!important}body.mls-enabled.mls-lightweight .full-start__button{transition:none!important}body.mls-enabled.mls-lightweight .card.focus .card__view,body.mls-enabled.mls-lightweight .card.hover .card__view{transform:none!important}body.mls-enabled.mls-lightweight .mls-preview-posters i{box-shadow:none!important}'
        ].join('\n');
        document.head.appendChild(style);
    }
    // Watch only the side menu. The whole page is watched just until the menu appears.
    var observedMenu;
    function observeMenu() {
        var root = document.querySelector('.menu') || document.body;
        if (!menuObserver || root === observedMenu) return;
        menuObserver.disconnect();
        observedMenu = root;
        menuObserver.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-action', 'data-component', 'href'] });
    }
    function scheduleMenuSync() {
        observeMenu();
        clearTimeout(syncTimer);
        syncTimer = setTimeout(renderNavigation, 60);
    }
    function init() {
        if (ready || !global.Lampa || !global.$ || !LampaOrGlobalReady()) return;
        Lampa = global.Lampa;
        $ = global.$;
        ready = true;
        if (Lampa.Storage.value(PREFIX + 'hero_home') === '' && Lampa.Storage.value(PREFIX + 'hero') !== '') Lampa.Storage.set(PREFIX + 'hero_home', setting('hero', true) ? 'true' : 'false');
        loadButtons();
        addStyle();
        if (Lampa.Modal && Lampa.Modal.listener) {
            ['fullshow', 'update'].forEach(function (name) { Lampa.Modal.listener.follow(name, function (event) { markMobileMenu(event.html); }); });
            markMobileMenu($('.modal'));
        }
        addSettings();
        registerHome();
        initVisuals();
        initInterfaceLayout();
        applyAppearance();
        menuObserver = new MutationObserver(function (mutations) {
            for (var i = 0; i < mutations.length; i++) {
                var target = mutations[i].target;
                if ($(target).closest('.menu').length) { scheduleMenuSync(); return; }
                for (var j = 0; j < mutations[i].addedNodes.length; j++) {
                    var node = mutations[i].addedNodes[j];
                    if (node.nodeType === 1 && (node.matches('.menu') || node.querySelector('.menu'))) { scheduleMenuSync(); return; }
                }
            }
        });
        observeMenu();
        global.addEventListener('resize', resizeHeader);
        if (global.ResizeObserver) new ResizeObserver(resizeHeader).observe(Lampa.Head.render()[0]);
        Lampa.Storage.listener.follow('change', function (event) {
            if (changingPreset) return;
            if (event.name === PREFIX + 'theme') { applyPresetDefaults(); return; }
            if (event.name === HOME_LAYOUT_KEY) { homeInstances.forEach(function (component) { layoutHome(component, false); }); return; }
            if (event.name === RESUME_HIDDEN_KEY) { scheduleHomeSync(); return; }
            if (event.name === BUTTONS_KEY) { loadButtons(); renderNavigation(); }
            else if (event.name && event.name.indexOf(PREFIX) === 0) { applyAppearance(); if (['mylampa_skin_hero_home', 'mylampa_skin_hero_movies', 'mylampa_skin_hero_series', 'mylampa_skin_resume'].indexOf(event.name) >= 0) syncHome(true); }
            else if (event.name === 'source') { featuredCache = {}; syncHome(false); }
            else if (event.name === 'online_watched_last') scheduleHomeSync();
        });
        Lampa.Listener.follow('activity', function () { setTimeout(function () { updateActive(); syncCardHeader(); homeInstances.forEach(function (component) { if (component.mlsHome && component.mlsHome.hero) component.mlsHome.hero.refresh(false); }); }, 0); });
        document.addEventListener('visibilitychange', function () { homeInstances.forEach(function (component) { if (component.mlsHome && component.mlsHome.hero) component.mlsHome.hero.refresh(false); }); });
        Lampa.Listener.follow('state:changed', function (event) {
            if (event.target === 'timeline' || event.target === 'favorite' && (['history', 'viewed', 'thrown'].indexOf(event.type) >= 0 || event.reason === 'profile' || event.reason === 'read')) scheduleHomeSync();
        });
        Lampa.Listener.follow('menu', scheduleMenuSync);
        Lampa.Listener.follow('app', function (event) { if (event.type === 'ready') scheduleMenuSync(); });
    }
    function LampaOrGlobalReady() {
        return global.Lampa.Head && global.Lampa.Head.render && global.Lampa.Head.render() && global.Lampa.Head.render().length !== 0 && global.Lampa.SettingsApi && global.Lampa.Storage;
    }
    global.MyLampaSkin = {
        version: VERSION,
        editor: function () { openEditor(true); },
        buttons: function () { return copy(buttons); },
        menu: function () { return collectMenu().map(function (item) { return { key: item.key, title: item.title }; }); },
        setButtons: function (value) { saveButtons(value); },
        refresh: function () { applyAppearance(); }
    };
    function boot() {
        if (ready) return;
        init();
        if (!ready) setTimeout(boot, 250);
    }
    boot();
})(typeof window !== 'undefined' ? window : null);
