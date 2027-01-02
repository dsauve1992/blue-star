const NodeEnvironment = require('jest-environment-node').TestEnvironment;

module.exports = class TorontoTimezoneEnvironment extends NodeEnvironment {
  constructor(config, context) {
    super(config, context);
    this.previousTimezone = process.env.TZ;
    process.env.TZ = 'America/Toronto';
  }

  async teardown() {
    if (this.previousTimezone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = this.previousTimezone;
    }
    await super.teardown();
  }
};
