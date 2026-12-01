'use strict';

// Public helpers used by LuCI status includes and older third-party status widgets.
window.progressbar = function(query, value, maximum, bytes) {
    const bar = document.querySelector(query);
    if (!bar?.firstElementChild) return;
    const percent = Math.max(0, Math.min(100, Math.floor(100 * Number(value) / (Number(maximum) || 100))));
    const format = v => bytes ? '%1024.2mB'.format(v) : v;
    bar.firstElementChild.style.width = percent + '%';
    bar.title = format(value) + ' / ' + format(maximum) + ' (' + percent + '%)';
};
window.renderBadge = function(icon, title, ...fields) {
    return E('span', { class: 'ifacebadge' }, [
        E('img', { src: icon, title: title || '' }), L.itemlist(E('span'), fields)
    ]);
};
window.renderBox = function(title, active, children, ...fields) {
    return E('div', { class: 'ifacebox' }, [
        E('div', { class: 'ifacebox-head center ' + (active ? 'active' : '') }, E('strong', {}, [title])),
        E('div', { class: 'ifacebox-body left' }, [L.itemlist(E('span'), fields), ...(children || [])])
    ]);
};
