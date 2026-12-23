/*!
 * Campaign Verdict: rules engine
 * MIT License. Pure functions, no network, no dependencies.
 * Every verdict can be traced to the numbers below; nothing here is a black box.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VerdictEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var Z = 1.96; // 95% confidence

  var DEFAULTS = {
    minDays: 7,        // do not judge before this many days (include your usual chat-to-sale lag)
    scaleRatio: 1.5,   // ROAS must reach this multiple of break-even (and be proven) to say Scale
    killRatio: 0.5,    // proven loss AND ROAS below this multiple of break-even means Kill, else Fix
    leakRatio: 0.7,    // a funnel stage below this share of your own median is flagged as a leak
    stopLoss: 0        // optional: Kill if this much is spent with zero sales (0 = off)
  };

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/[, ]/g, ''));
    return isFinite(n) ? n : null;
  }
  function pos(v) { var n = num(v); return n === null ? 0 : Math.max(0, n); }
  function ratio(a, b) { return b > 0 ? a / b : null; }
  function median(arr) {
    var a = arr.filter(function (x) { return x !== null && isFinite(x); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  var STAGES = [
    { key: 'ctr', label: 'Ad click-through (impressions to clicks)', fix: 'Test a new hook, creative or audience. People see the ad but do not click.' },
    { key: 'c2l', label: 'Click to lead or chat', fix: 'Check the landing page or chat opener, load speed and how fast you reply. People click but do not start a conversation.' },
    { key: 'l2q', label: 'Lead to qualified lead', fix: 'The ad is attracting the wrong people or promising the wrong thing. Tighten targeting, add a price or qualifier in the ad, or ask a screening question early.' },
    { key: 'q2s', label: 'Qualified lead to sale', fix: 'Interested people are not buying. Review price, follow-up speed, offer, stock and the sales conversation.' },
    { key: 'l2s', label: 'Lead to sale', fix: 'Leads are not turning into sales. Review price, follow-up speed, offer and the sales conversation, and start tracking a qualified-lead step to see where they drop.' }
  ];

  function funnelRates(c) {
    var impressions = pos(c.impressions), clicks = pos(c.clicks), leads = pos(c.leads), sales = pos(c.sales);
    var hasQ = num(c.qualified) !== null && String(c.qualified).trim() !== '';
    var qualified = hasQ ? pos(c.qualified) : null;
    var r = {
      ctr: ratio(clicks, impressions),
      c2l: ratio(leads, clicks),
      l2q: hasQ ? ratio(qualified, leads) : null,
      q2s: hasQ ? ratio(sales, qualified) : null,
      l2s: hasQ ? null : ratio(sales, leads)
    };
    return r;
  }

  function benchmarks(campaigns) {
    var rates = campaigns.map(funnelRates);
    var out = {};
    STAGES.forEach(function (s) {
      var vals = rates.map(function (r) { return r[s.key]; }).filter(function (x) { return x !== null; });
      out[s.key] = vals.length >= 3 ? median(vals) : null;
    });
    return out;
  }

  function neededSales(r, n) {
    // Smallest sales count at which the confidence band stops straddling break-even.
    if (Math.abs(r - 1) < 0.05) return Infinity;
    var need = r > 1 ? Math.pow(Z / (1 - 1 / r), 2) : Math.pow((Z * r) / (1 - r), 2);
    return Math.max(n + 1, Math.ceil(need));
  }

  function analyse(c, settings, bench) {
    var s = Object.assign({}, DEFAULTS, settings || {});
    var days = pos(c.days), spend = pos(c.spend), other = pos(c.other);
    var cost = spend + other;
    var sales = pos(c.sales), revenue = pos(c.revenue);
    var margin = num(c.margin);
    var leads = pos(c.leads), clicks = pos(c.clicks);
    var hasQ = num(c.qualified) !== null && String(c.qualified).trim() !== '';
    var qualified = hasQ ? pos(c.qualified) : null;

    var res = { name: c.name || 'Untitled', channel: c.channel || '', inputs: { days: days, cost: cost } };

    if (!(cost > 0) || margin === null || !(margin > 0) || margin > 100) {
      res.verdict = 'Incomplete';
      res.confidence = '';
      res.headline = 'Add spend and a gross margin between 1 and 100 to get a verdict.';
      res.why = ['Break-even depends on your margin. Without it the app cannot say whether a sale made money.'];
      res.next = [];
      return res;
    }

    var m = margin / 100;
    var be = 1 / m;
    var roas = revenue / cost;
    var r = roas / be;
    var profit = revenue * m - cost;
    var aov = sales > 0 ? revenue / sales : null;

    res.metrics = {
      breakEvenRoas: be, roas: roas, ratio: r, profit: profit,
      costPerLead: ratio(cost, leads),
      costPerQualified: hasQ ? ratio(cost, qualified) : null,
      costPerSale: sales > 0 ? cost / sales : null,
      breakEvenCostPerSale: aov !== null ? aov * m : null,
      aov: aov
    };
    var rates = funnelRates(c);
    res.rates = rates;

    // Funnel leak finder: compare each stage with the median of your own campaigns.
    var leaks = [];
    if (bench) {
      STAGES.forEach(function (st) {
        var mine = rates[st.key], med = bench[st.key];
        if (mine !== null && med !== null && med > 0) {
          var rel = mine / med;
          if (rel < s.leakRatio) leaks.push({ key: st.key, label: st.label, fix: st.fix, mine: mine, median: med, rel: rel });
        }
      });
      leaks.sort(function (a, b) { return a.rel - b.rel; });
    }
    res.leaks = leaks;

    var why = [], next = [];
    var lo = null, hi = null;
    if (sales > 0) {
      var rel2 = Z / Math.sqrt(sales);
      lo = roas * Math.max(0, 1 - rel2);
      hi = roas * (1 + rel2);
      res.band = { low: lo, high: hi };
    }

    function leakNext() {
      if (leaks.length) {
        next.push('Biggest leak versus your own campaigns: ' + leaks[0].label + '. ' + leaks[0].fix);
      } else if (bench && Object.keys(bench).some(function (k) { return bench[k] !== null; })) {
        next.push('No stage is clearly worse than your other campaigns, so look at the offer, price or margin rather than one funnel step.');
      } else {
        next.push('Add at least 3 campaigns to compare funnel stages against your own average and find the leak.');
      }
    }

    // 1. Too early (or days not entered)
    if (num(c.days) === null) {
      res.verdict = 'Hold';
      res.confidence = 'Low';
      res.headline = 'Add how many days this campaign has been live.';
      why.push('Verdicts wait for a minimum number of days, because sales often arrive after the click.');
      res.why = why; res.next = next;
      return res;
    }
    if (days < s.minDays) {
      res.verdict = 'Hold';
      res.confidence = 'Low';
      res.headline = 'Too early to judge: ' + days + ' of ' + s.minDays + ' minimum days.';
      why.push('Sales often arrive days after the click or first chat. Judging now risks killing a campaign that has not finished converting.');
      next.push('Do not change budget yet. Re-check after day ' + s.minDays + '.');
      res.why = why; res.next = next;
      return res;
    }

    // 2. No sales yet
    if (sales === 0) {
      if (s.stopLoss > 0 && cost >= s.stopLoss) {
        res.verdict = 'Kill';
        res.confidence = 'Medium';
        res.headline = 'Stop-loss hit: spent ' + Math.round(cost) + ' with zero sales.';
        why.push('You set a stop-loss of ' + s.stopLoss + ' for campaigns with no sales, and this one passed it after ' + days + ' days.');
        next.push('Pause it. Before relaunching, change the offer or audience, not only the creative.');
      } else if (hasQ && qualified === 0 && leads >= 20) {
        res.verdict = 'Fix';
        res.confidence = 'Medium';
        res.headline = leads + ' leads, none qualified: lead quality is the problem.';
        why.push('People are responding, but none meet your qualification bar.');
        next.push(STAGES[2].fix);
      } else if (leads === 0 && clicks >= 100) {
        res.verdict = 'Fix';
        res.confidence = 'Medium';
        res.headline = clicks + ' clicks and no leads: the step after the click is broken.';
        why.push('Clicks are arriving but nobody starts a chat or fills the form.');
        next.push(STAGES[1].fix);
      } else {
        res.verdict = 'Hold';
        res.confidence = 'Low';
        res.headline = 'No sales recorded yet.';
        why.push('With zero sales there is nothing to measure profit against. This is not a failure yet.');
        next.push('Keep budget flat and record sales as they close. Optionally set a stop-loss in settings so the app can call a Kill.');
      }
      res.why = why; res.next = next;
      return res;
    }

    // 3. Compare the confidence band with break-even
    var beTxt = be.toFixed(2) + 'x';
    why.push('Break-even all-in ROAS is ' + beTxt + ' (1 divided by your ' + margin + '% margin). This campaign is at ' + roas.toFixed(2) + 'x, which is ' + r.toFixed(2) + ' times break-even.');
    why.push('With ' + sales + ' sales, the likely range for true ROAS is ' + lo.toFixed(2) + 'x to ' + hi.toFixed(2) + 'x (95% band).');
    if (other > 0) why.push('ROAS uses spend plus your other costs (' + Math.round(cost) + ' in total).');

    if (lo >= be) {
      res.confidence = sales >= 30 ? 'High' : 'Medium';
      if (r >= s.scaleRatio) {
        res.verdict = 'Scale';
        res.headline = 'Proven profitable with room to spare.';
        why.push('Even the low end of the range is above break-even, and the central estimate is at least ' + s.scaleRatio + 'x break-even.');
        next.push('Raise the budget in small steps (about 20% at a time) and re-check after each step. Stop stepping up if ROAS drifts toward break-even.');
      } else {
        res.verdict = 'Continue';
        res.headline = 'Profitable, but the margin of safety is thin.';
        why.push('The whole range sits above break-even, but the central estimate is under ' + s.scaleRatio + 'x break-even.');
        next.push('Hold the budget. Test one change at a time (creative, offer or audience) to lift ROAS before scaling.');
      }
    } else if (hi < be) {
      res.confidence = sales >= 30 ? 'High' : 'Medium';
      if (r < s.killRatio) {
        res.verdict = 'Kill';
        res.headline = 'Proven loss-making, far below break-even.';
        why.push('Even the high end of the range is below break-even, and the estimate is under ' + s.killRatio + 'x break-even.');
        next.push('Pause it and move the budget to your best campaign. Before relaunching, change the offer or audience, not only the creative.');
      } else {
        res.verdict = 'Fix';
        res.headline = 'Losing money, but close enough to be worth repairing.';
        why.push('Even the high end of the range is below break-even, but the estimate is above ' + s.killRatio + 'x break-even, so a fix could get it over the line.');
        leakNext();
      }
    } else {
      res.verdict = 'Hold';
      res.confidence = 'Low';
      var more = neededSales(r, sales);
      var lean = r >= 1 ? 'leaning profitable' : 'leaning loss-making';
      if (!isFinite(more)) {
        res.headline = 'Too close to call: the campaign sits almost exactly at break-even.';
        why.push('No realistic amount of extra data will separate it from break-even. Decide on strategy: a bigger margin, a higher price or a better offer.');
        next.push('Change something that moves margin or conversion, then measure again.');
      } else {
        var add = more - sales;
        var pace = days > 0 ? sales / days : 0;
        var eta = pace > 0 ? Math.ceil(add / pace) : null;
        res.needMore = { sales: add, days: eta };
        res.headline = 'Not enough data to call it (' + lean + ').';
        why.push('The range crosses break-even, so a profit or a loss are both still possible.');
        next.push('Do not change the budget yet. About ' + add + ' more sales' + (eta ? ' (roughly ' + eta + ' more days at the current pace)' : '') + ' would settle it.');
      }
    }

    res.why = why; res.next = next;
    return res;
  }

  function analyseAll(campaigns, settings) {
    var bench = benchmarks(campaigns);
    return { bench: bench, results: campaigns.map(function (c) { return analyse(c, settings, bench); }) };
  }

  // ---- CSV helpers -------------------------------------------------------
  var ALIASES = {
    name: ['name', 'campaign', 'campaignname', 'adset', 'adname'],
    channel: ['channel', 'platform', 'source'],
    days: ['days', 'dayslive', 'daysrunning', 'runtime'],
    spend: ['spend', 'adspend', 'amountspent', 'cost', 'budgetspent'],
    other: ['other', 'othercosts', 'othercost', 'agentcost', 'extracosts'],
    impressions: ['impressions', 'impr', 'reach'],
    clicks: ['clicks', 'linkclicks', 'clicksall'],
    leads: ['leads', 'conversations', 'chats', 'messages', 'results', 'conversationsstarted'],
    qualified: ['qualified', 'qualifiedleads', 'sqls', 'mqls'],
    sales: ['sales', 'orders', 'purchases', 'customers', 'conversions'],
    revenue: ['revenue', 'salesvalue', 'purchasevalue', 'conversionvalue', 'income'],
    margin: ['margin', 'grossmargin', 'marginpct', 'margin%']
  };

  function splitLine(line, delim) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function parseCSV(text) {
    var lines = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
    if (lines.length < 2) return { rows: [], unmapped: [], error: 'Paste a header row plus at least one data row.' };
    var delim = lines[0].indexOf('\t') >= 0 ? '\t' : (lines[0].indexOf(';') >= 0 && lines[0].indexOf(',') < 0 ? ';' : ',');
    var heads = splitLine(lines[0], delim).map(function (h) { return h.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9%]/g, ''); });
    var map = {}, used = {};
    Object.keys(ALIASES).forEach(function (field) {
      for (var i = 0; i < heads.length; i++) {
        if (!used[i] && ALIASES[field].indexOf(heads[i]) >= 0) { map[field] = i; used[i] = true; break; }
      }
    });
    var unmapped = heads.map(function (h, i) { return used[i] ? null : h; }).filter(Boolean);
    var rows = lines.slice(1).map(function (line) {
      var cells = splitLine(line, delim);
      var row = {};
      Object.keys(map).forEach(function (f) {
        var v = (cells[map[f]] || '').trim();
        row[f] = f === 'name' || f === 'channel' ? v : v.replace(/[%$€£,\s]/g, '');
      });
      return row;
    });
    return { rows: rows, unmapped: unmapped, mapped: Object.keys(map) };
  }

  return { analyse: analyse, analyseAll: analyseAll, benchmarks: benchmarks, parseCSV: parseCSV, DEFAULTS: DEFAULTS, STAGES: STAGES };
});
