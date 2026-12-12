import { useCallback, useEffect, useRef, useState } from 'react';

export function useToast() {
  const [message, setMessage] = useState('');
  const timeout = useRef(null);
  useEffect(() => () => window.clearTimeout(timeout.current), []);

  const notify = useCallback((text) => {
    window.clearTimeout(timeout.current);
    setMessage(text);
    timeout.current = window.setTimeout(() => setMessage(''), 3500);
  }, []);

  return [message, notify];
}
