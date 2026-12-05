import * as gallery from 'apioai.wallpapers';

// LuCI's function actions receive the request globals in their execution scope.
return {
    list: function() { gallery.list({http}); },
    thumbnail: function() { gallery.thumbnail({http}); },
    current: function() { gallery.current({http}); },
    change: function() { gallery.change({http, ctx, ubus}); }
};
