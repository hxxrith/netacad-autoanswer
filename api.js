async function requestProvider(message) {
  try {
    return (await chrome.runtime.sendMessage(message)) || { error: "Error: No provider response." };
  } catch {
    return { error: "Error: Extension background is unavailable. Reload this page." };
  }
}
async function hasProviderKey() {
  return (await requestProvider({ action: "providerStatus" })).configured === true;
}
async function getAiAnswer(question, answers) {
  const result = await requestProvider({ action: "providerQuestion", question, answers });
  return result.error || result.answer;
}
async function getAiAnswersForBatch(questions) {
  return requestProvider({ action: "providerBatch", questions });
}
