/* Phase 1 (Marketplace): Central brand configuration — edit here, no code changes needed */
(function () {
  // Shop name shown on the welcome screen, header, sign-in sheet and About page.
  const SHOP_NAME = 'Sri Sai Lakshmi Organic Store';

  // One slogan per calendar month (index 0 = January). Max five words each.
  const MONTHLY_SLOGANS = [
    'Start Fresh, Live Healthy', // January
    'Love Nature, Eat Better', // February
    'Grow Healthy, Live Happy', // March
    'Fresh Food, Fresh Life', // April
    'Choose Green, Stay Healthy', // May
    'Eat Natural, Feel Wonderful', // June
    'Good Food, Good Health', // July
    'Pure Nature, Pure Living', // August
    'Harvest Goodness, Live Better', // September
    'Eat Organic, Stay Energetic', // October
    'Nature Feeds, Health Leads', // November
    'End Fresh, Begin Healthy' // December
  ];

  /** Slogan for the visitor's current calendar month (or for a given Date). */
  function getMonthlySlogan(date = new Date()) {
    return MONTHLY_SLOGANS[date.getMonth()] || MONTHLY_SLOGANS[0];
  }

  window.AppConfig = Object.freeze({
    shopName: SHOP_NAME,
    monthlySlogans: Object.freeze(MONTHLY_SLOGANS.slice()),
    getMonthlySlogan
  });
})();
