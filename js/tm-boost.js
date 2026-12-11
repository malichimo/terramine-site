// tm-boost.js — the signed-in player's Boost Level multiplier for the portal's earnings estimates.
// Mirrors the app (utils/BoostLevels.ts): the multiplier comes from config/economy.boostLevels and
// the player's TerraAcre count (users.propertyCount). Before effectiveAt, or if the config is missing
// or invalid, it stays at the old flat 20x. Keep the rules the same as the app's copy.
(function () {
  var LEGACY = 20;
  var TMBoost = { mult: LEGACY, level: null, loaded: false, rentMult: 1 };

  // Dec 14 base rent cut: config/economy.rent = { effectiveAt: ISO, multiplier: 0 < m <= 1 }. Mirrors the
  // app's utils/RentCut.ts. Before effectiveAt, or with a missing or invalid section, rent stays at 1 (full).
  function parseRent(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var at = typeof raw.effectiveAt === 'string' ? Date.parse(raw.effectiveAt) : NaN;
    if (!isFinite(at)) return null;
    var m = raw.multiplier;
    if (typeof m !== 'number' || !isFinite(m) || m <= 0 || m > 1) return null;
    return { at: at, mult: m };
  }

  function parse(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var at = typeof raw.effectiveAt === 'string' ? Date.parse(raw.effectiveAt) : NaN;
    if (!isFinite(at)) return null;
    if (!Array.isArray(raw.levels) || !raw.levels.length || raw.levels.length > 20) return null;
    var out = [], prev = 0;
    for (var i = 0; i < raw.levels.length; i++) {
      var l = raw.levels[i];
      if (!l || typeof l !== 'object') return null;
      var m = l.multiplier;
      if (typeof m !== 'number' || !isFinite(m) || m < 1 || m > 100) return null;
      var last = i === raw.levels.length - 1;
      var u = l.upToAcres;
      if (last) {
        if (u !== undefined && u !== null) return null;
        out.push({ level: i + 1, upTo: null, mult: m });
      } else {
        if (typeof u !== 'number' || Math.floor(u) !== u || u < 0) return null;
        if (i > 0 && u <= prev) return null;
        out.push({ level: i + 1, upTo: u, mult: m });
        prev = u;
      }
    }
    return { at: at, levels: out };
  }

  function levelFor(levels, acres) {
    var n = typeof acres === 'number' && isFinite(acres) && acres > 0 ? Math.floor(acres) : 0;
    for (var i = 0; i < levels.length; i++) {
      if (levels[i].upTo === null || n <= levels[i].upTo) return levels[i];
    }
    return levels[levels.length - 1];
  }

  TMBoost.fmt = function (m) {
    return (Math.round(m * 100) / 100).toString().replace(/\.0+$/, '') + 'x';
  };

  // Reads config/economy and the player's doc; sets TMBoost.mult. Never throws; on any problem it
  // leaves the multiplier at the flat 20x.
  TMBoost.load = function (db, uid) {
    return Promise.all([
      db.collection('config').doc('economy').get(),
      db.collection('users').doc(uid).get()
    ]).then(function (r) {
      var econ = r[0].exists ? (r[0].data() || {}) : {};
      var rent = parseRent(econ.rent);
      TMBoost.rentMult = rent && Date.now() >= rent.at ? rent.mult : 1;
      var cfg = parse(econ.boostLevels);
      var acres = r[1].exists ? (r[1].data() || {}).propertyCount : null;
      if (cfg && Date.now() >= cfg.at && typeof acres === 'number') {
        var lv = levelFor(cfg.levels, acres);
        TMBoost.mult = lv.mult;
        TMBoost.level = lv.level;
      } else {
        TMBoost.mult = LEGACY;
        TMBoost.level = null;
      }
      TMBoost.loaded = true;
      return TMBoost;
    }).catch(function () { return TMBoost; });
  };

  window.TMBoost = TMBoost;
})();
