import { useEffect, useState } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { ConfigProvider, theme as antdTheme } from 'antd';
import { subscribeToSettings } from './lib/settings';
import { db } from './lib/db';
import { syncSupabaseOnStartup } from './lib/supabase';
import { MainLayout } from './components/MainLayout';
import { Dashboard } from './pages/Dashboard';
import { VocabularyManager } from './pages/VocabularyManager';
import { FlashcardReview } from './pages/FlashcardReview';
import { SettingsPage } from './pages/SettingsPage';
import { GrammarManager } from './pages/GrammarManager';
import { QuizPage } from './pages/QuizPage';
import { ListeningPage } from './pages/ListeningPage';
import { PomodoroPage } from './pages/PomodoroPage';
import { TodoPage } from './pages/TodoPage';
import { SentenceStudioPage } from './pages/SentenceStudioPage';
import { CompactView } from './components/CompactView';
import './App.css';

const detectMode = (): 'popup' | 'sidepanel' | 'dashboard' => {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  if (modeParam === 'popup') return 'popup';
  if (modeParam === 'sidepanel') return 'sidepanel';
  if (modeParam === 'dashboard') return 'dashboard';
  
  // If we have a hash route (e.g. #/settings or #/todos), it is the dashboard
  if (window.location.hash && window.location.hash.length > 1) {
    return 'dashboard';
  }
  
  // Fallback detection using chrome extension API
  if (typeof chrome !== 'undefined' && chrome.extension?.getViews) {
    try {
      const views = chrome.extension.getViews({ type: 'popup' });
      if (views.includes(window)) {
        return 'popup';
      }
    } catch (e) {
      // ignore
    }
  }
  
  // In extension context without a hash route, default to sidepanel
  return 'sidepanel';
};

function App() {
  const [themeMode, setThemeMode] = useState<'system'|'light'|'dark'>('light');
  const [mode, setMode] = useState<'popup' | 'sidepanel' | 'dashboard'>(detectMode);

  useEffect(() => {
    const applyClasses = (m: 'popup' | 'sidepanel' | 'dashboard') => {
      const body = document.body;
      const html = document.documentElement;
      if (m === 'popup') {
        body.classList.add('popup-mode');
        body.classList.remove('sidepanel-mode', 'dashboard-mode');
        html.classList.add('popup-mode');
        html.classList.remove('sidepanel-mode', 'dashboard-mode');
      } else if (m === 'sidepanel') {
        body.classList.add('sidepanel-mode');
        body.classList.remove('popup-mode', 'dashboard-mode');
        html.classList.add('sidepanel-mode');
        html.classList.remove('popup-mode', 'dashboard-mode');
      } else {
        body.classList.add('dashboard-mode');
        body.classList.remove('popup-mode', 'sidepanel-mode');
        html.classList.add('dashboard-mode');
        html.classList.remove('popup-mode', 'sidepanel-mode');
      }
    };

    applyClasses(mode);

    const handleResize = () => {
      const params = new URLSearchParams(window.location.search);
      if (!params.get('mode')) {
        const newMode = detectMode();
        setMode(newMode);
        applyClasses(newMode);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => { window.removeEventListener('resize', handleResize); };
  }, [mode]);

  // Track the side panel for the background shortcut toggle.
  useEffect(() => {
    if (mode !== 'sidepanel') return;

    let isUnmounted = false;
    let port: chrome.runtime.Port | null = null;
    let heartbeatTimer: any = null;

    const connectPort = () => {
      if (isUnmounted) return;
      if (typeof chrome === 'undefined' || !chrome.runtime?.connect) return;

      try {
        port = chrome.runtime.connect({ name: 'sidepanel' });

        port.onDisconnect.addListener(() => {
          port = null;
          if (!isUnmounted) {
            // Reconnect if service worker restarted while panel is open
            setTimeout(connectPort, 200);
          }
        });

        clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
          try {
            port?.postMessage({ type: 'HEARTBEAT' });
          } catch {}
        }, 25000);
      } catch (e) {
        console.warn("Side panel port connect failed:", e);
      }
    };

    connectPort();

    let customShortcutKey = 'e';
    let customModifiers = { metaOrCtrl: true, shift: true, alt: false };

    if (typeof chrome !== 'undefined' && chrome.commands?.getAll) {
      try {
        chrome.commands.getAll((commands) => {
          const cmd = commands.find(c => c.name === 'open_side_panel');
          if (cmd?.shortcut) {
            const parts = cmd.shortcut.toLowerCase().split('+');
            const lastKey = parts[parts.length - 1];
            customShortcutKey = lastKey;
            customModifiers = {
              metaOrCtrl: parts.includes('command') || parts.includes('ctrl') || parts.includes('macctrl'),
              shift: parts.includes('shift'),
              alt: parts.includes('alt') || parts.includes('option')
            };
          }
        });
      } catch {
        // ignore
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      const keyLower = e.key.toLowerCase();
      const codeMatches = e.code.toLowerCase() === `key${customShortcutKey.toLowerCase()}`;

      // Default Cmd/Ctrl + Shift + E
      const isDefault = isCmdOrCtrl && e.shiftKey && (keyLower === 'e' || e.code === 'KeyE');

      // Custom shortcut if reconfigured in chrome://extensions/shortcuts
      const isCustom = 
        (!customModifiers.metaOrCtrl || isCmdOrCtrl) &&
        (!customModifiers.shift || e.shiftKey) &&
        (!customModifiers.alt || e.altKey) &&
        (keyLower === customShortcutKey.toLowerCase() || codeMatches);

      if (isDefault || isCustom) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
          chrome.runtime.sendMessage({ action: 'CLOSE_SIDE_PANEL_BY_SHORTCUT' })
            .then((result: { ok?: boolean; error?: string }) => {
              if (!result?.ok) console.error('Failed to close side panel via keyboard shortcut:', result?.error);
            })
            .catch((error) => console.error('Failed to close side panel via keyboard shortcut:', error));
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      isUnmounted = true;
      clearInterval(heartbeatTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (port) {
        try {
          port.disconnect();
        } catch {}
      }
    };
  }, [mode]);

  useEffect(() => {
    const unsubscribe = subscribeToSettings((settings) => {
      setThemeMode(settings.theme || 'light');
    });
    return () => { unsubscribe(); };
  }, []);

  useEffect(() => {
    syncSupabaseOnStartup(db).catch((err) => {
      console.warn('[Supabase] Startup sync skipped:', err);
    });
  }, []);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    if (isDark) {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
  }, [isDark]);

  return (
    <ConfigProvider
      theme={{
        algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: isDark ? '#21C7F5' : '#1E5BD6',
          colorPrimaryHover: isDark ? '#5AD7FA' : '#0B1F6B',
          colorSuccess: isDark ? '#34D399' : '#059669',
          colorWarning: isDark ? '#FBBF24' : '#D97706',
          colorError: isDark ? '#F87171' : '#DC2626',
          colorInfo: isDark ? '#21C7F5' : '#1E5BD6',
          fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
          borderRadius: 8,
          borderRadiusLG: 14,
          colorBgContainer: isDark ? '#0B1742' : '#FFFFFF',
          colorBgBase: isDark ? '#07102E' : '#F5F7FC',
          colorText: isDark ? '#EEF3FF' : '#0A1430',
          colorTextSecondary: isDark ? '#D8E2FF' : '#485081',
          colorBorder: isDark ? 'rgba(216, 226, 255, 0.12)' : '#D9DEEC',
          colorBorderSecondary: isDark ? 'rgba(216, 226, 255, 0.06)' : '#E8ECF6',
        },
        components: {
          Card: {
            borderRadiusLG: 16,
            colorBorderSecondary: isDark ? 'rgba(216, 226, 255, 0.12)' : '#D9DEEC',
          },
          Button: {
            controlHeight: 34,
            controlHeightSM: 28,
            borderRadius: 8,
            borderRadiusSM: 6,
            colorPrimary: '#1E5BD6',
            colorPrimaryHover: '#0B1F6B',
            fontWeight: 600,
          },
          Input: {
            borderRadius: 8,
            controlHeight: 38,
          },
          Select: {
            borderRadius: 8,
            controlHeight: 38,
          },
          Table: {
            headerBg: 'transparent',
            headerColor: isDark ? '#D8E2FF' : '#485081',
            borderRadiusLG: 12,
          },
          Modal: {
            borderRadiusLG: 16,
          },
          Tag: {
            borderRadius: 6,
          },
          Menu: {
            itemBorderRadius: 8,
            itemSelectedBg: isDark ? 'rgba(33, 199, 245, 0.14)' : '#EAF1FF',
            itemSelectedColor: isDark ? '#21C7F5' : '#1E5BD6',
            itemHoverBg: isDark ? 'rgba(216, 226, 255, 0.06)' : '#EAF1FF',
            itemHoverColor: isDark ? '#EEF3FF' : '#0B1F6B',
          }
        }
      }}
    >
      {mode === 'popup' || mode === 'sidepanel' ? (
        <CompactView />
      ) : (
        <HashRouter>
          <Routes>
            <Route path="/" element={<MainLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="vocabulary" element={<VocabularyManager />} />
              <Route path="writing-studio" element={<SentenceStudioPage />} />
              <Route path="grammar" element={<GrammarManager />} />
              <Route path="flashcards" element={<FlashcardReview />} />
              <Route path="quizzes" element={<QuizPage />} />
              <Route path="listening" element={<ListeningPage />} />
              <Route path="todos" element={<TodoPage defaultTab="tasks" />} />
              <Route path="todos/dashboard" element={<TodoPage defaultTab="dashboard" />} />
              <Route path="todos/tasks" element={<TodoPage defaultTab="tasks" />} />
              <Route path="pomodoro" element={<PomodoroPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </HashRouter>
      )}
    </ConfigProvider>
  );
}

export default App;
