'use strict';
'require baseclass';
'require poll';

return baseclass.extend({
    set(node, property, value) {
        if (node[property] !== value) node[property] = value;
    },
    poll(refresh, seconds, signal) {
        // Let LuCI retain control of the interval, manual pause and in-flight requests.
        if (signal?.aborted) return;
        const tick = () => document.hidden || signal?.aborted ? undefined : refresh();
        poll.add(tick, seconds);
        signal?.addEventListener('abort', () => poll.remove(tick), { once: true });
    }
});
