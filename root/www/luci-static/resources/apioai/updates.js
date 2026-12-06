'use strict';
'require baseclass';
'require poll';

return baseclass.extend({
    set(node, property, value) {
        if (node[property] !== value) node[property] = value;
    },
    poll(refresh, seconds) {
        // Let LuCI retain control of the interval, manual pause and in-flight requests.
        poll.add(() => document.hidden ? undefined : refresh(), seconds);
    }
});
