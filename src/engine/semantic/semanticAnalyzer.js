/**
 * Optional AI-assisted semantic analysis layer.
 *
 * Architectural invariant:
 * - Deterministic safety checks always run independently and never depend on an LLM.
 * - When AI_PROVIDER is 'none' (default) or unconfigured, this layer returns no findings
 *   with zero external network calls or paid API dependencies.
 * - External semantic providers can be plugged in cleanly via registerProvider().
 */

class SemanticAnalyzer {
  constructor(config = {}) {
    this.providerName = config.aiProvider || 'none';
    this.apiKey = config.aiApiKey || '';
    this.model = config.aiModel || '';
    this.timeoutMs = config.aiTimeoutMs || 3000;
    this.providers = new Map();
  }

  registerProvider(name, handler) {
    if (!name || typeof handler !== 'function') {
      throw new Error('Semantic provider requires a name and async analyze handler');
    }
    this.providers.set(name, handler);
  }

  isEnabled() {
    return this.providerName !== 'none' && this.providers.has(this.providerName);
  }

  async analyze(transcript, context = {}) {
    if (!this.isEnabled()) {
      return {
        executed: false,
        provider: this.providerName,
        advisoryFindings: [],
      };
    }

    const handler = this.providers.get(this.providerName);
    const findings = await handler(transcript, {
      apiKey: this.apiKey,
      model: this.model,
      timeoutMs: this.timeoutMs,
      ...context,
    });

    return {
      executed: true,
      provider: this.providerName,
      advisoryFindings: Array.isArray(findings) ? findings : [],
    };
  }
}

module.exports = {
  SemanticAnalyzer,
};
