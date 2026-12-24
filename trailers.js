(function () {
    'use strict';

    if (window.__lampaTrailersOrder) return;
    window.__lampaTrailersOrder = true;

    var VERSION = '1.0.0';
    var COMPONENT = 'trailers_order';
    var KEY_ENABLED = 'trailers_order_enabled';
    var KEY_ONLY = 'trailers_order_only_trailers';
    var LANGS = ['uk', 'ru', 'en'];
    var TYPES = { Trailer: 0, Teaser: 1 };
    var CACHE_MINUTES = 60 * 24 * 7;
    var WAIT_MS = 8000;
    var ICON = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="2" y="4.5" width="20" height="15" rx="4" stroke="currentColor" stroke-width="2"/>' +
        '<path d="M10 8.8v6.4l5.2-3.2z" fill="currentColor"/></svg>';

    function tr(name) {
        return Lampa.Lang.translate(name);
    }

    function option(key) {
        var value = Lampa.Storage.get(key, 'true');
        return value !== false && value !== 'false';
    }

    function addTranslations() {
        Lampa.Lang.add({
            trailers_order_title: { uk: 'Трейлери', ru: 'Трейлеры', en: 'Trailers' },
            trailers_order_enabled: {
                uk: 'Українська → російська → англійська',
                ru: 'Украинский → русский → английский',
                en: 'Ukrainian → Russian → English'
            },
            trailers_order_enabled_descr: {
                uk: 'Порядок мов за кнопкою «Трейлери». Вимкнено — стандартний список Lampa',
                ru: 'Порядок языков за кнопкой «Трейлеры». Выключено — стандартный список Lampa',
                en: 'Language order behind the Trailers button. Off: the standard Lampa list'
            },
            trailers_order_only: {
                uk: 'Лише трейлери й тизери',
                ru: 'Только трейлеры и тизеры',
                en: 'Trailers and teasers only'
            },
            trailers_order_only_descr: {
                uk: 'Приховує уривки, інтерв’ю та ролики зі зйомок',
                ru: 'Скрывает отрывки, интервью и ролики со съёмок',
                en: 'Hides clips, interviews and behind the scenes videos'
            },
            trailers_order_lang_uk: { uk: 'Українською', ru: 'На украинском', en: 'Ukrainian' },
            trailers_order_lang_ru: { uk: 'Російською', ru: 'На русском', en: 'Russian' },
            trailers_order_lang_en: { uk: 'Англійською', ru: 'На английском', en: 'English' },
            trailers_order_lang_other: { uk: 'Іншими мовами', ru: 'На других языках', en: 'Other languages' },
            trailers_order_trailer: { uk: 'Трейлер', ru: 'Трейлер', en: 'Trailer' },
            trailers_order_teaser: { uk: 'Тизер', ru: 'Тизер', en: 'Teaser' },
            trailers_order_video: { uk: 'Відео', ru: 'Видео', en: 'Video' },
            trailers_order_empty: { uk: 'Трейлерів не знайдено', ru: 'Трейлеры не найдены', en: 'No trailers found' }
        });
    }

    function addSettings() {
        Lampa.SettingsApi.addComponent({ component: COMPONENT, name: tr('trailers_order_title'), icon: ICON });
        Lampa.SettingsApi.addParam({
            component: COMPONENT,
            param: { name: KEY_ENABLED, type: 'trigger', 'default': true },
            field: { name: tr('trailers_order_enabled'), description: tr('trailers_order_enabled_descr') }
        });
        Lampa.SettingsApi.addParam({
            component: COMPONENT,
            param: { name: KEY_ONLY, type: 'trigger', 'default': true },
            field: { name: tr('trailers_order_only'), description: tr('trailers_order_only_descr') }
        });
    }

    function langRank(video) {
        var index = LANGS.indexOf(video.iso_639_1);
        return index < 0 ? LANGS.length : index;
    }

    function typeRank(video) {
        return TYPES.hasOwnProperty(video.type) ? TYPES[video.type] : 2;
    }

    function publishedAt(video) {
        return new Date(video.published_at).getTime() || 0;
    }

    function arrange(videos) {
        var seen = {};
        var list = videos.filter(function (video) {
            if (!video || !video.key || seen[video.key]) return false;
            // The player and the thumbnails only understand YouTube keys.
            if (!video.url && video.site && video.site !== 'YouTube') return false;
            seen[video.key] = true;
            return true;
        });

        if (option(KEY_ONLY)) {
            var trailers = list.filter(function (video) { return typeRank(video) < 2; });
            // Clips are better than an empty list.
            if (trailers.length) list = trailers;
        }

        return list.sort(function (a, b) {
            return langRank(a) - langRank(b) ||
                typeRank(a) - typeRank(b) ||
                Number(Boolean(b.official)) - Number(Boolean(a.official)) ||
                publishedAt(b) - publishedAt(a);
        });
    }

    function toItem(video) {
        var image = video.icon || 'https://img.youtube.com/vi/' + video.key + '/default.jpg';
        var type = ['trailers_order_trailer', 'trailers_order_teaser', 'trailers_order_video'][typeRank(video)];
        var subtitle = [tr(type), tr(video.official ? 'full_trailer_official' : 'full_trailer_no_official')];

        if (publishedAt(video)) subtitle.push(Lampa.Utils.parseTime(video.published_at).full);

        return {
            title: Lampa.Utils.shortText(video.name || '', 50),
            subtitle: subtitle.join(' - '),
            id: video.key,
            player: video.player,
            code: video.iso_639_1,
            url: video.url || 'https://www.youtube.com/watch?v=' + video.key,
            youtube: typeof video.youtube !== 'undefined' ? video.youtube : true,
            icon: '<img class="size-youtube" src="' + image + '" />',
            template: 'selectbox_icon',
            thumbnail: image
        };
    }

    function toContent() {
        Lampa.Controller.toggle('content');
    }

    function play(item, playlist) {
        toContent();

        if (Lampa.Platform.is('android') && Lampa.Storage.field('player_launch_trailers') === 'youtube' && item.youtube) {
            Lampa.Android.openYoutube(item.id);
        } else {
            Lampa.Player.play(item);
            Lampa.Player.playlist(playlist);
        }
    }

    function show(videos) {
        var items = [];
        var playlist = [];
        var group = -1;

        arrange(videos).forEach(function (video) {
            var rank = langRank(video);
            var item = toItem(video);

            if (rank !== group) {
                items.push({ title: tr('trailers_order_lang_' + (LANGS[rank] || 'other')), separator: true });
                group = rank;
            }
            items.push(item);
            playlist.push(item);
        });

        if (!playlist.length) {
            Lampa.Noty.show(tr('trailers_order_empty'));
            return toContent();
        }

        Lampa.Select.show({
            title: 'YouTube - ' + tr('title_trailers'),
            items: items,
            onSelect: function (item) { play(item, playlist); },
            onBack: toContent
        });
    }

    // Lampa has already loaded the TMDB language and English; only the missing languages are requested.
    function loadMissing(path, videos, done) {
        var missing = LANGS.filter(function (lang) {
            return !videos.some(function (video) { return video.iso_639_1 === lang; });
        });
        var left = missing.length;
        var result = videos.slice();
        var finished = false;
        var timer;

        function finish() {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            done(result);
        }

        if (!left) return finish();
        timer = setTimeout(finish, WAIT_MS);

        missing.forEach(function (lang) {
            Lampa.Api.sources.tmdb.get(path, { langs: lang }, function (json) {
                if (json && json.results) result = result.concat(json.results);
                if (!--left) finish();
            }, function () {
                if (!--left) finish();
            }, { life: CACHE_MINUTES });
        });
    }

    function open(path, videos) {
        var cancelled = false;

        Lampa.Loading.start(function () {
            cancelled = true;
            Lampa.Loading.stop();
            toContent();
        });

        loadMissing(path, videos, function (result) {
            if (cancelled) return;
            Lampa.Loading.stop();
            show(result);
        });
    }

    function videosPath(event) {
        var movie = event.data.movie;
        var method = event.object && event.object.method || (movie.first_air_date || movie.name ? 'tv' : 'movie');
        return method + '/' + movie.id + '/videos';
    }

    function realVideos(event) {
        return event.data.videos.results.filter(function (video) { return !video.trailers_order_stub; });
    }

    // Lampa drops the button when there is nothing in the TMDB language and English.
    // A stub keeps it in place until we know whether another language has a trailer.
    function keepButton(event) {
        var videos = event.data && event.data.videos;
        if (option(KEY_ENABLED) && videos && videos.results && !videos.results.length) {
            videos.results.push({ trailers_order_stub: true });
        }
    }

    function takeButton(event) {
        if (!event.data || !event.data.movie || !event.data.videos || !event.data.videos.results) return;

        var button = event.body.find('.view--trailer').not('.button--priority');
        if (!button.length) return;

        var path = videosPath(event);
        var videos = realVideos(event);
        var events = $._data && $._data(button[0], 'events');
        var native = (events && events['hover:enter'] || []).map(function (entry) { return entry.handler; });

        button.off('hover:enter').on('hover:enter', function () {
            var args = arguments;
            var self = this;

            if (option(KEY_ENABLED) || !native.length) open(path, videos);
            else native.forEach(function (handler) { handler.apply(self, args); });
        });

        if (videos.length) return;

        button.addClass('hide');
        event.data.videos.results = [];

        loadMissing(path, videos, function (result) {
            if (!arrange(result).length) return button.remove();
            videos = result;
            event.data.videos.results = result;
            button.removeClass('hide');
            if (event.link && event.link.items && event.link.items[0]) event.link.items[0].emit('groupButtons');
        });
    }

    function init() {
        addTranslations();
        addSettings();

        Lampa.Listener.follow('full', function (event) {
            if (event.type === 'start') keepButton(event);
            else if (event.type === 'complite') takeButton(event);
        });

        window.LAMPA_TRAILERS_ORDER = { version: VERSION, arrange: arrange };
    }

    function waitForLampa(attempt) {
        if (window.Lampa && Lampa.Listener && Lampa.SettingsApi && Lampa.Lang && Lampa.Storage) init();
        else if (attempt < 120) setTimeout(function () { waitForLampa(attempt + 1); }, 500);
    }

    waitForLampa(0);
})();
