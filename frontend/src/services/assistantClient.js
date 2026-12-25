import { getBrowserWeather } from './weatherClient.js';

export const sendAssistantRequest = async (client, payload, { weatherRequest = getBrowserWeather, onConversation = () => {}, streamRequest, onDelta } = {}) => {
  try {
    if (payload.inputType === 'VOICE' && streamRequest) return await streamRequest(payload, onDelta);
    return (await client.post('/ai/chat', payload, { timeout: 105000 })).data;
  } catch (error) {
    const fallback = error.response?.data;
    if (!fallback?.weatherFallback?.city || !fallback.conversationId) throw error;
    onConversation(fallback.conversationId);
    const weather = await weatherRequest(fallback.weatherFallback.city);
    const response = `${weather.city}: ${weather.temperature}°C, ${weather.condition}. Feels like ${weather.feelsLike}°C.`;
    await client.post(`/conversations/${fallback.conversationId}/messages`, { role: 'user', content: payload.message });
    await client.post(`/conversations/${fallback.conversationId}/messages`, { role: 'assistant', content: response });
    return { response, conversationId: fallback.conversationId, action: { type: 'WEATHER', data: weather } };
  }
};
