/* =====================================================================
   NOVUS · DEPARTMENTS + KPIs  (window.NovusDepartments)
   Screen 3 on the boardroom screens shows one department's KPIs.
   Each department has its own code: that code opens ONLY that department.
   The Management code opens every screen and every department.

   >>> SAMPLE LIST: replace with Novus's real departments, codes and targets. <<<

   Each KPI:
     t       name shown on the screen
     unit    '%', 'days', 'hrs', 'php' (peso, shown in millions) or '' (a count)
     target  the goal
     better  'high' (more is better) or 'low' (less is better)
     db      a function that works the number out from the shipment database (live data), or
     v       a fixed sample number (until that department's data is connected)
     trend   the last 5 months (sample), for the small line under the number

   Demo only: the codes are in this public file. In the live version each staff account gets a
   department at sign-in and the server decides what it can open (server/roles.js).
   ===================================================================== */
(function (root) {
  'use strict';
  var MANAGEMENT_CODE = '2026';

  function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; }

  var LIST = [
    {
      id: 'ops', name: 'Operations', code: '1101',
      kpis: [
        { t: 'Active shipments', unit: '', target: 12, better: 'high', db: function (o) { return o.active.length; }, trend: [9, 11, 10, 12, 13] },
        { t: 'On-time arrival', unit: '%', target: 90, better: 'high', v: 92.4, trend: [88, 90.1, 89.5, 91.2, 92] },
        { t: 'Free-time alerts (3 days)', unit: '', target: 0, better: 'low', db: function (o) { return o.ft.length; }, trend: [3, 2, 2, 1, 1] },
        { t: 'Arrival to release', unit: 'days', target: 4, better: 'low', v: 3.6, trend: [4.4, 4.1, 3.9, 3.8, 3.7] },
        { t: 'Bookings confirmed in 24 hrs', unit: '%', target: 95, better: 'high', v: 93.1, trend: [90, 91.5, 92, 94, 93.5] },
        { t: 'Delays caused by Novus', unit: '', target: 0, better: 'low', db: function (o) { return o.delays.filter(function (s) { return s.delay.by === 'novus'; }).length; }, trend: [2, 1, 1, 0, 1] }
      ]
    },
    {
      id: 'customs', name: 'Customs Brokerage', code: '1102',
      kpis: [
        { t: 'Entries in customs now', unit: '', target: 0, better: 'info', db: function (o) { return o.customs.length; }, trend: [4, 5, 3, 6, 4] },
        { t: 'Entries on hold', unit: '', target: 0, better: 'low', db: function (o) { return o.hold.length; }, trend: [2, 1, 2, 1, 1] },
        { t: 'Red + yellow lane share', unit: '%', target: 30, better: 'low', db: function (o) { return pct(o.red.length + o.yellow.length, o.customs.length); }, trend: [34, 31, 29, 33, 30] },
        { t: 'Average clearance time', unit: 'days', target: 3, better: 'low', v: 2.8, trend: [3.4, 3.2, 3, 2.9, 2.9] },
        { t: 'Entries lodged within 24 hrs of arrival', unit: '%', target: 95, better: 'high', v: 88, trend: [84, 86, 85, 89, 87] },
        { t: 'Duties paid on time', unit: '%', target: 100, better: 'high', v: 99.2, trend: [98, 98.5, 99, 99.4, 99] }
      ]
    },
    {
      id: 'trucking', name: 'Trucking & Delivery', code: '1103',
      kpis: [
        { t: 'Delivered · last 30 days', unit: '', target: 5, better: 'high', db: function (o) { return o.delivered.length; }, trend: [4, 6, 5, 5, 6] },
        { t: 'Released, waiting for a truck', unit: '', target: 0, better: 'info', db: function (o) { return o.byStage[4]; }, trend: [2, 1, 3, 2, 1] },
        { t: 'On-time delivery', unit: '%', target: 95, better: 'high', v: 95.6, trend: [93, 94, 94.8, 95.1, 95.4] },
        { t: 'Proof of delivery back in 24 hrs', unit: '%', target: 90, better: 'high', v: 81, trend: [76, 78, 80, 79, 82] },
        { t: 'Trips per truck per week', unit: '', target: 10, better: 'high', v: 9.4, trend: [8.6, 9, 9.1, 9.3, 9.5] },
        { t: 'Damage or loss claims', unit: '', target: 0, better: 'low', v: 0, trend: [1, 0, 0, 1, 0] }
      ]
    },
    {
      id: 'sales', name: 'Sales & Customer Service', code: '1104',
      kpis: [
        { t: 'Quote requests answered in 4 hrs', unit: '%', target: 90, better: 'high', v: 87, trend: [80, 83, 85, 86, 88] },
        { t: 'Quote win rate', unit: '%', target: 30, better: 'high', v: 34, trend: [28, 30, 31, 33, 32] },
        { t: 'New accounts this month', unit: '', target: 5, better: 'high', v: 6, trend: [3, 4, 5, 4, 5] },
        { t: 'Repeat customers', unit: '%', target: 65, better: 'high', v: 71, trend: [66, 67, 69, 70, 70] },
        { t: 'Customer complaints', unit: '', target: 3, better: 'low', v: 2, trend: [5, 4, 3, 3, 2] },
        { t: 'Shipments waiting on the customer', unit: '', target: 0, better: 'info', db: function (o) { return o.delays.filter(function (s) { return s.delay.customer; }).length; }, trend: [3, 4, 2, 3, 2] }
      ]
    },
    {
      id: 'accounting', name: 'Accounting & Billing', code: '1105',
      kpis: [
        { t: 'Collections this month', unit: 'php', target: 7.5, better: 'high', v: 6.9, trend: [6.2, 6.8, 7.1, 7.4, 7.0] },
        { t: 'Receivables over 60 days', unit: 'php', target: 1.0, better: 'low', v: 1.2, trend: [1.6, 1.5, 1.4, 1.3, 1.25] },
        { t: 'Invoices out within 2 days of delivery', unit: '%', target: 95, better: 'high', v: 93, trend: [88, 90, 91, 92, 93] },
        { t: 'Billing errors', unit: '', target: 2, better: 'low', v: 1, trend: [4, 3, 3, 2, 2] },
        { t: 'Suppliers paid on time', unit: '%', target: 98, better: 'high', v: 98.5, trend: [96, 97, 97.5, 98, 98] },
        { t: 'Month-end close', unit: 'days', target: 5, better: 'low', v: 6, trend: [8, 7, 7, 6, 6] }
      ]
    },
    {
      id: 'hr', name: 'HR & Admin', code: '1106',
      kpis: [
        { t: 'Open roles', unit: '', target: 0, better: 'info', v: 6, trend: [4, 5, 7, 6, 6] },
        { t: 'Time to hire', unit: 'days', target: 30, better: 'low', v: 24, trend: [35, 32, 29, 27, 25] },
        { t: 'Attendance rate', unit: '%', target: 96, better: 'high', v: 97.2, trend: [95.5, 96, 96.4, 97, 97.1] },
        { t: 'Training hours per employee', unit: 'hrs', target: 4, better: 'high', v: 3.5, trend: [2, 2.5, 3, 3.2, 3.4] },
        { t: 'Staff turnover · 12 months', unit: '%', target: 10, better: 'low', v: 8.5, trend: [11, 10.4, 9.8, 9, 8.7] },
        { t: 'Applicants this month', unit: '', target: 40, better: 'high', v: 48, trend: [30, 36, 41, 44, 46] }
      ]
    }
  ];

  /* how a KPI is doing against its target: ['ok'|'close'|'behind'|'info', label] */
  function grade(k, v) {
    if (k.better === 'info') return ['info', 'For awareness'];
    var t = k.target;
    if (k.better === 'high') {
      if (v >= t) return ['ok', 'On target'];
      return v >= t * 0.95 ? ['close', 'Close'] : ['behind', 'Behind'];
    }
    if (v <= t) return ['ok', 'On target'];
    var slack = t === 0 ? 1 : t * 0.1;
    return v <= t + slack ? ['close', 'Close'] : ['behind', 'Behind'];
  }
  function fmt(unit, v) {
    var n = Math.round(v * 10) / 10;
    if (unit === '%') return n + '%';
    if (unit === 'php') return '₱' + n.toFixed(1) + 'M';
    if (unit === 'days') return n + (n === 1 ? ' day' : ' days');
    if (unit === 'hrs') return n + ' hrs';
    return String(n);
  }

  root.NovusDepartments = {
    MANAGEMENT_CODE: MANAGEMENT_CODE,
    list: LIST,
    get: function (id) { return LIST.filter(function (d) { return d.id === id; })[0] || null; },
    byCode: function (code) { code = String(code || '').trim(); return LIST.filter(function (d) { return d.code === code; })[0] || null; },
    grade: grade,
    fmt: fmt
  };
})(typeof window !== 'undefined' ? window : globalThis);
