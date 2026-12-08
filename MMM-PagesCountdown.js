Module.register('MMM-PagesCountdown', {

  /**
   * Keep the built-in indicator on every regular page by default.
   */
  defaults: {
    modules: [],
    excludes: [], // Keep for compatibility
    fixed: ['MMM-PagesCountdown'],
    hiddenPages: {},
    animationTime: 1000,
    rotationTime: 0,
    timings: { default: 0 },
    rotationFirstPage: 0, // Keep for compatibility
    rotationHomePage: 0,
    rotationDelay: 10000,
    homePage: 0,
    useLockString: true,
  },

  getStyles() {
    return ['page-countdown.css'];
  },

  getDom() {
    const indicator = document.createElement('div');
    indicator.className = 'pages-countdown';
    indicator.setAttribute('role', 'group');
    indicator.setAttribute('aria-label', 'Display pages');
    this.indicatorButtons = this.config.modules.map((_, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = `Page ${index + 1}`;
      button.setAttribute('aria-label', button.title);
      button.addEventListener('click', () => {
        this.sendNotification('PAGE_CHANGED', index);
        this.notificationReceived('PAGE_CHANGED', index);
      });

      const dot = document.createElement('span');
      dot.className = 'pages-countdown-dot';
      dot.setAttribute('aria-hidden', 'true');
      button.append(dot);
      indicator.append(button);
      return button;
    });
    this.updateIndicator();
    return indicator;
  },

  updateIndicator() {
    this.sweep?.cancel();
    this.sweep = null;
    if (!this.indicatorButtons) return;

    const page = Number(this.curPage);
    this.indicatorButtons.forEach((button, index) => {
      if (index === page) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });

    const activeButton = this.indicatorButtons[page];
    if (!activeButton || this.countdownDuration <= 0) return;

    this.sweep = activeButton.firstElementChild.animate(
      [{ '--pages-countdown-sweep': '0turn' }, { '--pages-countdown-sweep': '1turn' }],
      { duration: this.countdownDuration, fill: 'forwards' }
    );
    this.sweep.currentTime = performance.now() - this.countdownStarted;
  },

  /**
   * Modulo that also works with negative numbers.
   *
   * @param {number} x The dividend
   * @param {number} n The divisor
   */
  mod(x, n) {
    return ((x % n) + n) % n;
  },

  /**
   * Pseudo-constructor for our module. Makes sure that values aren't negative,
   * and sets the default current page to 0.
   */
  start() {
    // Clamp homePage value to [0, num pages).
    if (this.config.homePage >= this.config.modules.length || this.config.homePage < 0) {
      this.config.homePage = 0;
    }
    this.curPage = this.config.homePage;
    this.rotationPaused = false;
    this.countdownDuration = 0;

    // Compatibility
    if (this.config.excludes.length) {
      Log.warn('[MMM-PagesCountdown] The config option "excludes" is deprecated. Please use "fixed" instead.');
      this.config.fixed = this.config.excludes;
    }

    if (this.config.rotationFirstPage) {
      Log.warn('[MMM-PagesCountdown] The config option "rotationFirstPage" is deprecated. Please use "rotationHomePage" instead.');
      this.config.rotationHomePage = this.config.rotationFirstPage;
    }

    if (this.config.rotationTime) {
      Log.warn('[MMM-PagesCountdown] The config option "rotationTime" is deprecated. Please use "timings" instead.');
      this.config.timings.default = this.config.rotationTime;
    }

    // Disable rotation if an invalid input is given
    this.config.timings.default = Math.max(this.config.timings.default, 0);
    this.config.rotationDelay = Math.max(this.config.rotationDelay, 0);
    this.config.rotationHomePage = Math.max(this.config.rotationHomePage, 0);

    if (!this.config.useLockString) {
      Log.log('[MMM-PagesCountdown] User opted to not use lock strings!');
    }
  },

  /**
   * Handles incoming notifications. Responds to the following:
   *   'PAGE_CHANGED' - Set the page to the specified payload page.
   *   'PAGE_INCREMENT' - Move to the next page.
   *   'PAGE_DECREMENT' - Move to the previous page.
   *   'DOM_OBJECTS_CREATED' - Starts the module.
   *   'QUERY_PAGE_NUMBER' - Requests the current page number
   *   'PAUSE_ROTATION' - Stops rotation
   *   'RESUME_ROTATION' - Resumes rotation
   *   'HOME_PAGE' - Calls PAGED_CHANGED with the default home page.
   *   'SHOW_HIDDEN_PAGE' - Shows the (in the payload) specified hidden
   *                        page by name
   *   'LEAVE_HIDDEN_PAGE' - Hides the currently showing hidden page and
   *                         resumes showing the last page
   *
   * @param {string} notification the notification ID
   * @param {number|string} payload the page to change to/by
   */
  notificationReceived(notification, payload) {
    switch (notification) {
      case 'PAGE_CHANGED':
        Log.log(`[MMM-PagesCountdown] received a notification to change to page ${payload} of type ${typeof payload}.`);
        this.curPage = payload;
        this.updatePages();
        break;
      case 'PAGE_INCREMENT':
        Log.log('[MMM-PagesCountdown] received a notification to increment pages!');
        this.changePageBy(payload, 1);
        this.updatePages();
        break;
      case 'PAGE_DECREMENT':
        Log.log('[MMM-PagesCountdown] received a notification to decrement pages!');
        // We can't just pass in -payload for situations where payload is null
        // JS will coerce -payload to -0.
        this.changePageBy(payload ? -payload : payload, -1);
        this.updatePages();
        break;
      case 'DOM_OBJECTS_CREATED':
        Log.log('[MMM-PagesCountdown] received that all objects are created; will now hide things!');
        this.sendNotification('MAX_PAGES_CHANGED', this.config.modules.length);
        this.sendNotification('NEW_PAGE', this.curPage);
        this.animatePageChange();
        this.resetTimerWithDelay(0);
        break;
      case 'QUERY_PAGE_NUMBER':
        this.sendNotification('PAGE_NUMBER_IS', this.curPage);
        break;
      case 'PAUSE_ROTATION':
        this.setRotation(false);
        break;
      case 'RESUME_ROTATION':
        this.setRotation(true);
        break;
      case 'HOME_PAGE':
        this.notificationReceived('PAGE_CHANGED', this.config.homePage);
        break;
      case 'SHOW_HIDDEN_PAGE':
        Log.log(`[MMM-PagesCountdown] received a notification to change to the hidden page "${payload}" of type "${typeof payload}".`);
        this.setRotation(false);
        this.showHiddenPage(payload);
        break;
      case 'LEAVE_HIDDEN_PAGE':
        Log.log('[MMM-PagesCountdown] received a notification to leave the current hidden page.');
        this.animatePageChange();
        this.setRotation(true);
        break;
      default: // Do nothing
    }
  },

  /**
   * Changes the internal page number by the specified amount. If the provided
   * amount is invalid, use the fallback amount. If the fallback amount is
   * missing or invalid, do nothing.
   *
   * @param {number} amt the amount of pages to move forward by. Accepts
   * negative numbers.
   * @param {number} fallback the fallback value to use. Accepts negative
   * numbers.
   */
  changePageBy(amt, fallback) {
    if (typeof amt !== 'number' && typeof fallback === 'undefined') {
      Log.warn(`[MMM-PagesCountdown] ${amt} is not a number!`);
    }

    if (typeof amt === 'number' && !Number.isNaN(amt)) {
      this.curPage = this.mod(
        this.curPage + amt,
        this.config.modules.length
      );
    } else if (typeof fallback === 'number') {
      this.curPage = this.mod(
        this.curPage + fallback,
        this.config.modules.length
      );
    }
  },

  /**
   * Handles hiding the current page's elements and showing the next page's
   * elements.
   */
  updatePages() {
    // Update if there's at least one page.
    if (this.config.modules.length !== 0) {
      this.animatePageChange();
      if (!this.rotationPaused) {
        this.resetTimerWithDelay(0);
      } else {
        this.updateIndicator();
      }
      this.sendNotification('NEW_PAGE', this.curPage);
    } else { Log.error('[MMM-PagesCountdown] Pages are not properly defined!'); }
  },

  /**
   * Animates the page change from the previous page to the current one. This
   * assumes that there is a discrepancy between the page currently being shown
   * and the page that is meant to be shown.
   *
   * @param {string} [targetPageName] the name of the hiddenPage we want to show.
   * Optional and only used when we want to switch to a hidden page
   */
  animatePageChange(targetPageName) {
    let lockStringObj = { lockString: this.identifier };
    if (!this.config.useLockString) {
      // Passing in an undefined object is equivalent to not passing it in at
      // all, effectively providing only one arg to the hide and show calls
      lockStringObj = undefined;
    }

    // Hides all modules not on the current page. This hides any module not
    // meant to be shown.

    const self = this;
    let modulesToShow;
    if (typeof targetPageName !== 'undefined') {
      modulesToShow = this.config.hiddenPages[targetPageName];
    } else {
      modulesToShow = this.config.fixed.concat(this.config.modules[this.curPage]);
    }
    const animationTime = self.config.animationTime / 2;

    MM.getModules()
      .exceptWithClass(modulesToShow)
      .enumerate(module => module.hide(animationTime, () => {}, lockStringObj));

    // Shows all modules meant to be on the current page, after a small delay.
    setTimeout(() => {
      MM.getModules()
        .withClass(modulesToShow)
        .enumerate(module => module.show(animationTime, () => {}, lockStringObj));
    }, animationTime);
  },

  /**
   * Resets the page changing timer with a delay.
   *
   * @param {number} delay the delay, in milliseconds.
   */
  resetTimerWithDelay(delay) {
    clearTimeout(this.timer);
    const { timings, rotationHomePage, homePage } = this.config;
    const rotates = timings.default > 0 || Object.keys(timings).length > 1;
    const duration = Number(rotates ? timings[this.curPage] || timings.default : rotationHomePage);

    this.countdownDuration = Number.isFinite(duration) && duration > 0 ? duration + (delay || 0) : 0;
    this.countdownStarted = performance.now();
    if (this.countdownDuration > 0) {
      const notification = rotates ? 'PAGE_INCREMENT' : 'PAGE_CHANGED';
      const payload = rotates ? undefined : homePage;
      this.timer = setTimeout(() => {
        // MagicMirror excludes the sender, so process the event here as well.
        this.sendNotification(notification, payload);
        this.notificationReceived(notification, payload);
      }, this.countdownDuration);
    }
    this.updateIndicator();
  },

  /**
   * Pause or resume the page rotation. If the provided isRotating value is
   * set to true, it will resume the rotation. If the requested
   * state (f.e. isRotating === true) equals the current state, print a warning
   * and do nothing.
   *
   * @param {boolean} isRotating the parameter, if you want to pause or resume.
   */
  setRotation(isRotating) {
    const stateBaseString = isRotating ? 'resum' : 'paus';
    if (isRotating === !this.rotationPaused) {
      Log.warn(`[MMM-PagesCountdown] was asked to ${stateBaseString}e but rotation is already ${stateBaseString}ed!`);
    } else {
      Log.log(`[MMM-PagesCountdown] ${stateBaseString}ing rotation`);
      this.rotationPaused = !isRotating;
      if (!isRotating) {
        clearTimeout(this.timer);
        this.countdownDuration = 0;
        this.updateIndicator();
      } else {
        this.resetTimerWithDelay(this.config.rotationDelay);
      }
    }
  },

  /**
   * Handles hidden pages.
   *
   * @param {string} name the name of the hiddenPage we want to show
   */
  showHiddenPage(name) {
    // Only proceed if the named hidden page actually exists
    if (name in this.config.hiddenPages) {
      this.animatePageChange(name);
    } else {
      Log.error(`[MMM-PagesCountdown] Hidden page "${name}" does not exist!`);
    }
  },
});
