export class OverleafMcpError extends Error {
  constructor(code, message, options = {}) {
    super(message, options);
    this.name = this.constructor.name;
    this.code = code;
  }
}

export class ConfigurationError extends OverleafMcpError {
  constructor(message, options) {
    super('CONFIGURATION_ERROR', message, options);
  }
}

export class PathSecurityError extends OverleafMcpError {
  constructor(message, options) {
    super('PATH_OUTSIDE_PROJECT', message, options);
  }
}

export class GitOperationError extends OverleafMcpError {
  constructor(code, message, options = {}) {
    super(code, message, options);
    this.stderr = options.stderr;
    this.exitCode = options.exitCode;
  }
}

export class RemoteChangedError extends OverleafMcpError {
  constructor(message) {
    super('REMOTE_CHANGED', message);
  }
}
