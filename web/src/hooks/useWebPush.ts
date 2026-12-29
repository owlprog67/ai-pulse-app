import { useCallback, useEffect, useState } from 'react';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function useWebPush(apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>) {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setSupported(ok);
    if (!ok) return;

    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => {});
  }, []);

  const toggleSubscription = useCallback(async () => {
    if (!supported) {
      setStatusMessage('На iPhone сначала добавьте сайт на экран «Домой» через Safari → Поделиться.');
      return;
    }

    setBusy(true);
    setStatusMessage(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        await apiFetch('/api/push/unsubscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setSubscribed(false);
        setStatusMessage('Push-уведомления отключены');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatusMessage('Разрешение на уведомления отклонено в настройках браузера');
        return;
      }

      const { publicKey } = await apiFetch<{ publicKey: string }>('/api/push/vapid-public-key');
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(sub.toJSON()),
      });

      setSubscribed(true);
      setStatusMessage('Web Push подключён');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Не удалось подключить Web Push');
    } finally {
      setBusy(false);
    }
  }, [supported, apiFetch]);

  const sendTestPush = useCallback(async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await apiFetch('/api/push/test', { method: 'POST' });
      setStatusMessage('Тестовое уведомление отправлено');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Ошибка отправки теста');
    } finally {
      setBusy(false);
    }
  }, [apiFetch]);

  return {
    supported,
    subscribed,
    busy,
    statusMessage,
    toggleSubscription,
    sendTestPush,
  };
}
