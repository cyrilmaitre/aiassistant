// Problem collection shared by the readers and the rules.

export class Problems {
  constructor() {
    this.items = [];
  }

  error(file, line, message) {
    this.items.push({ level: 'ERROR', file, line, message });
  }

  warn(file, line, message) {
    this.items.push({ level: 'WARN', file, line, message });
  }

  info(file, line, message) {
    this.items.push({ level: 'INFO', file, line, message });
  }

  addAll(other) {
    this.items.push(...other.items);
  }

  get errorCount() {
    return this.items.filter((p) => p.level === 'ERROR').length;
  }

  get warnCount() {
    return this.items.filter((p) => p.level === 'WARN').length;
  }
}
