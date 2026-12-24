import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildModelWaterfall,
  classifyDashScopeError,
  getModelCapability,
  parseDashScopeSseText,
  trimChatHistory,
} from '../src/domain/aiModelCatalog.ts';

test('buildModelWaterfall ranks vision models without ever including text-only models', () => {
  const visionChain = buildModelWaterfall({ taskType: 'vision', preferredModel: 'auto' });
  assert.equal(visionChain[0], 'qwen4-max');
  assert.equal(visionChain[1], 'qwen3.8-max');
  assert.equal(visionChain[2], 'qwen3.8-2.4t-a95b');
  assert.ok(visionChain.includes('kimi-k3.1-pro'));
  assert.ok(visionChain.includes('glm-5.4'));
  assert.ok(visionChain.includes('qwen3.8-flash'));
  // Text-only models must NEVER enter vision waterfall
  assert.equal(visionChain.includes('deepseek-v4-pro-0813'), false);
  assert.equal(visionChain.includes('glm-5.3'), false);
});

test('buildModelWaterfall includes deepseek-v4-pro-0813 in text chain and qwen-vl-ocr near top of ocr chain', () => {
  const textChain = buildModelWaterfall({ taskType: 'text', preferredModel: 'auto' });
  assert.equal(textChain[0], 'qwen4-max');
  assert.ok(textChain.includes('deepseek-v4-pro-0813'));
  assert.ok(textChain.includes('glm-5.3'));
  assert.equal(textChain.includes('qwen-vl-ocr'), false);

  const ocrChain = buildModelWaterfall({ taskType: 'ocr', preferredModel: 'auto' });
  assert.ok(ocrChain.slice(0, 2).includes('qwen-vl-ocr'));
  assert.equal(ocrChain.includes('deepseek-v4-pro-0813'), false);
});

test('buildModelWaterfall skips exhausted models and respects manual preferred model', () => {
  const skipped = buildModelWaterfall({
    taskType: 'vision',
    preferredModel: 'auto',
    exhaustedModels: new Set(['qwen4-max', 'qwen3.8-max']),
  });
  assert.equal(skipped[0], 'qwen3.8-2.4t-a95b');
  assert.equal(skipped.includes('qwen4-max'), false);

  const manual = buildModelWaterfall({
    taskType: 'vision',
    preferredModel: 'kimi-k3.1-pro',
  });
  assert.equal(manual[0], 'kimi-k3.1-pro');
  assert.equal(manual[1], 'qwen4-max');

  // If user manually picked a text-only model on a vision request, auto-skip it safely
  const manualTextOnVision = buildModelWaterfall({
    taskType: 'vision',
    preferredModel: 'deepseek-v4-pro-0813',
  });
  assert.equal(manualTextOnVision[0], 'qwen4-max');
  assert.equal(manualTextOnVision.includes('deepseek-v4-pro-0813'), false);

  // If user manually picked qwen-vl-ocr in OCR mode and switched to Photo (vision), exclude it
  const ocrOnVision = buildModelWaterfall({
    taskType: 'vision',
    preferredModel: 'qwen-vl-ocr',
    fallbackModel: 'unknown-text-model',
  });
  assert.equal(ocrOnVision[0], 'qwen4-max');
  assert.equal(ocrOnVision.includes('qwen-vl-ocr'), false);
  assert.equal(ocrOnVision.includes('unknown-text-model'), false);
});

test('classifyDashScopeError distinguishes permanent FreeTierOnly quota exhaustion from temporary throttling and bad auth', () => {
  const freeTier = classifyDashScopeError(
    403,
    'AllocationQuota.FreeTierOnly',
    'Free tier of the model has been exhausted.'
  );
  assert.equal(freeTier.shouldFallback, true);
  assert.equal(freeTier.markExhausted, true);

  const throttle = classifyDashScopeError(429, 'Throttling.RateQuota', 'Requests rate limit exceeded');
  assert.equal(throttle.shouldFallback, true);
  assert.equal(throttle.markExhausted, false);

  const throttleAlloc = classifyDashScopeError(
    429,
    'Throttling.AllocationQuota',
    'Rate quota exceeded, please retry later'
  );
  assert.equal(throttleAlloc.shouldFallback, true);
  assert.equal(throttleAlloc.markExhausted, false);

  const badAuth = classifyDashScopeError(401, 'InvalidApiKey', 'Incorrect API key provided');
  assert.equal(badAuth.shouldFallback, false);
  assert.equal(badAuth.markExhausted, false);
});

test('parseDashScopeSseText concatenates delta.content and ignores reasoning_content and [DONE]', () => {
  const sse = [
    'data: {"choices":[{"delta":{"reasoning_content":"先估算叉燒飯重量..."}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"{\\"name_tc\\":\\"叉燒飯\\","}}]}',
    'data: {"choices":[{"delta":{"content":"\\"calories\\":680}"}}]}',
    'data: [DONE]',
  ].join('\n');

  const content = parseDashScopeSseText(sse);
  assert.equal(content, '{"name_tc":"叉燒飯","calories":680}');
});

test('getModelCapability accurately reflects thinking support and trimChatHistory caps turns', () => {
  assert.equal(getModelCapability('qwen4-max')?.supportsThinking, true);
  assert.equal(getModelCapability('qwen-vl-ocr')?.supportsThinking, false);
  assert.equal(getModelCapability('deepseek-v4-pro-0813')?.supportsVision, false);

  const msgs = Array.from({ length: 16 }, (_, i) => ({
    role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `msg-${i}`,
  }));
  const trimmed = trimChatHistory(msgs, 6);
  assert.equal(trimmed.length, 12);
  assert.equal(trimmed[0].content, 'msg-4');
  assert.equal(trimmed[11].content, 'msg-15');
});
