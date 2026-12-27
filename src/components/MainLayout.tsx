import React, { useState } from 'react';
import { Layout, Button, Tooltip } from 'antd';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { 
  BookMarked, Layers, LayoutDashboard, Settings, BookOpen, 
  ListTodo, Globe, Timer, Sun, Moon, ChevronRight,
  BarChart3, PanelLeftClose, PanelLeftOpen, Headphones, Gamepad2, PenTool
} from 'lucide-react';
import { useSettings, saveSettings } from '../lib/settings';
import { translate } from '../lib/localization';
import { db } from '../lib/db';
import { useLiveQuery } from 'dexie-react-hooks';

import { DeepSeekProxyWidget } from './DeepSeekProxyWidget';
import { PomodoroTimerWidget } from './PomodoroTimerWidget';
import { GeometricBackground } from './GeometricBackground';

const { Content, Sider } = Layout;

interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  badgeVariant?: 'sky' | 'amber' | 'emerald' | 'subtle';
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

export const MainLayout: React.FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('english-space-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const navigate = useNavigate();
  const location = useLocation();
  const settings = useSettings();
  const currentLang = settings.language || 'vi';

  const isDark = settings.theme === 'dark' || (
    settings.theme === 'system' && 
    typeof window !== 'undefined' && 
    window.matchMedia && 
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  // Live queries to show gamified dynamic badges
  const words = useLiveQuery(() => db.words.toArray()) || [];
  const totalWords = words.length;
  const dueReviews = words.filter(w => w.next_review && new Date(w.next_review) <= new Date() && w.status !== 'mastered').length;

  const pendingTodos = useLiveQuery(() => db.todos.filter(t => t.status === 'pending').toArray()) || [];
  const pendingCount = pendingTodos.length;

  const activeMistakes = useLiveQuery(() => db.writing_mistakes.filter(m => !m.resolved).toArray()) || [];
  const activeMistakeCount = activeMistakes.length;

  const navSections: NavSection[] = [
    {
      items: [
        { 
          key: '/', 
          icon: <LayoutDashboard size={17} />, 
          label: translate('dashboard', currentLang),
        },
      ]
    },
    {
      title: currentLang === 'vi' ? 'Học tập & Luyện viết' : 'Learn & Practice',
      items: [
        { 
          key: '/writing-studio', 
          icon: <PenTool size={17} />, 
          label: currentLang === 'vi' ? 'Luyện viết câu' : 'Sentence Studio',
          badge: activeMistakeCount > 0 ? `${activeMistakeCount} ${currentLang === 'vi' ? 'lỗi' : 'notes'}` : 'Studio',
          badgeVariant: activeMistakeCount > 0 ? 'amber' : 'sky'
        },
        { 
          key: '/vocabulary', 
          icon: <BookMarked size={17} />, 
          label: translate('vocabulary', currentLang),
          badge: totalWords > 0 ? `${totalWords}` : undefined,
          badgeVariant: 'subtle'
        },
        { 
          key: '/grammar', 
          icon: <BookOpen size={17} />, 
          label: translate('grammar', currentLang),
        },
        { 
          key: '/flashcards', 
          icon: <Layers size={17} />, 
          label: translate('flashcards', currentLang),
          badge: dueReviews > 0 ? `${dueReviews}` : undefined,
          badgeVariant: dueReviews > 0 ? 'amber' : 'subtle'
        },
        { 
          key: '/quizzes', 
          icon: <Gamepad2 size={17} />, 
          label: translate('quizzes', currentLang),
        },
        { 
          key: '/listening', 
          icon: <Headphones size={17} />, 
          label: translate('listeningNav', currentLang),
        },
      ]
    },
    {
      title: translate('tasksAndNotesSection', currentLang),
      items: [
        { 
          key: '/todos/dashboard', 
          icon: <BarChart3 size={17} />, 
          label: translate('todoNavDashboard', currentLang),
        },
        { 
          key: '/todos', 
          icon: <ListTodo size={17} />, 
          label: translate('todoNavTasks', currentLang),
          badge: pendingCount > 0 ? `${pendingCount} ${currentLang === 'vi' ? 'chưa xong' : 'pending'}` : undefined,
          badgeVariant: 'amber'
        },
      ]
    },
    {
      title: currentLang === 'vi' ? 'CÔNG CỤ & HỆ THỐNG' : 'TOOLS & SYSTEM',
      items: [
        { 
          key: '/pomodoro', 
          icon: <Timer size={17} />, 
          label: translate('pomodoroTimer', currentLang),
        },
        { 
          key: '/settings', 
          icon: <Settings size={17} />, 
          label: translate('settings', currentLang),
        },
      ]
    }
  ];

  const allItems = navSections.flatMap(s => s.items);
  const currentTitle = allItems.find(m => m.key === location.pathname)?.label || 'EngExt Pro';

  const toggleTheme = () => {
    saveSettings({ theme: isDark ? 'light' : 'dark' });
  };

  const toggleSidebar = () => {
    setSidebarCollapsed(previous => {
      const next = !previous;
      try {
        window.localStorage.setItem('english-space-sidebar-collapsed', String(next));
      } catch {
        // The sidebar still works when storage is unavailable.
      }
      return next;
    });
  };

  return (
    <Layout style={{ minHeight: '100vh', background: 'transparent', position: 'relative' }}>
      <style>{`
        .eng-sidebar-btn {
          transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1) !important;
        }
        .eng-sidebar-btn:hover {
          transform: translateX(2px);
        }
        .eng-sidebar-btn:focus-visible,
        .eng-sidebar-toggle:focus-visible {
          outline: 2px solid var(--primary);
          outline-offset: 2px;
        }
      `}</style>

      <Sider 
        theme={isDark ? 'dark' : 'light'} 
        width={252}
        collapsedWidth={72}
        collapsed={sidebarCollapsed}
        trigger={null}
        className="glass-sidebar"
        style={{ 
          position: 'relative', 
          borderRight: '1px solid var(--surface-border)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 10,
          background: isDark ? '#081236' : '#FFFFFF',
        }}
      >
        {/* Brand Header — VNPT AI Palette */}
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: sidebarCollapsed ? 'center' : 'space-between',
          gap: 10,
          margin: sidebarCollapsed ? '16px 8px 12px' : '16px 12px 12px',
          padding: sidebarCollapsed ? 6 : '8px 10px',
          borderRadius: 12,
          background: isDark ? '#0B1F6B' : '#EAF1FF',
          border: '1px solid var(--surface-border)'
        }}>
          {!sidebarCollapsed && <>
          <div style={{
            position: 'relative',
            width: 32,
            height: 32,
            borderRadius: 8,
            overflow: 'hidden',
            border: '1px solid var(--surface-border)',
            flexShrink: 0
          }}>
            <img 
              src="/logo.png" 
              alt="Logo" 
              style={{ 
                width: '100%', 
                height: '100%', 
                objectFit: 'cover',
              }} 
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
            <span style={{ 
              fontWeight: 700, 
              fontSize: '14px', 
              color: 'var(--text-primary)',
              letterSpacing: '-0.02em',
              lineHeight: 1.2
            }}>
              English Space
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 500 }}>
              Reading & Writing Studio
            </span>
          </div>
          </>}
          <Tooltip title={sidebarCollapsed
            ? (currentLang === 'vi' ? 'Mở thanh bên' : 'Expand sidebar')
            : (currentLang === 'vi' ? 'Thu gọn thanh bên' : 'Collapse sidebar')}>
            <button
              type="button"
              className="eng-sidebar-toggle"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed
                ? (currentLang === 'vi' ? 'Mở thanh bên' : 'Expand sidebar')
                : (currentLang === 'vi' ? 'Thu gọn thanh bên' : 'Collapse sidebar')}
              aria-expanded={!sidebarCollapsed}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: 30, height: 30, flexShrink: 0, cursor: 'pointer',
                borderRadius: 8,
                border: '1px solid var(--surface-border)',
                background: 'var(--surface-card)',
                color: 'var(--text-secondary)',
              }}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
          </Tooltip>
        </div>

        {/* Clean Sidebar Navigation */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px' }}>
          {navSections.map((section, sIdx) => (
            <div key={sIdx} style={{ marginBottom: 16 }}>
              {section.title && !sidebarCollapsed && (
                <div style={{
                  padding: '4px 10px 6px 10px',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                }}>
                  {section.title}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {section.items.map((item) => {
                  const isSelected = location.pathname === item.key;
                  return (
                    <Tooltip key={item.key} title={sidebarCollapsed ? `${item.label}${item.badge ? ` · ${item.badge}` : ''}` : undefined} placement="right">
                    <button
                      type="button"
                      onClick={() => navigate(item.key)}
                      aria-label={sidebarCollapsed ? `${item.label}${item.badge ? `, ${item.badge}` : ''}` : undefined}
                      aria-current={isSelected ? 'page' : undefined}
                      className="eng-sidebar-btn"
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: sidebarCollapsed ? 'center' : 'space-between',
                        padding: sidebarCollapsed ? '8px' : '8px 10px',
                        borderRadius: 10,
                        cursor: 'pointer',
                        userSelect: 'none',
                        position: 'relative',
                        background: isSelected ? 'var(--primary-light)' : 'transparent',
                        border: isSelected
                          ? `1px solid ${isDark ? 'rgba(33, 199, 245, 0.28)' : '#C7D8FA'}`
                          : '1px solid transparent',
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) {
                          e.currentTarget.style.background = isDark
                            ? 'rgba(216, 226, 255, 0.06)'
                            : '#F5F7FC';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) {
                          e.currentTarget.style.background = 'transparent';
                        }
                      }}
                    >
                      {/* Icon + Label */}
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 7,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            background: isSelected ? 'var(--primary)' : 'transparent',
                            color: isSelected ? (isDark ? '#0B0E14' : '#FFFFFF') : 'var(--text-secondary)',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {item.icon}
                        </span>

                        {!sidebarCollapsed && <span
                          style={{
                            fontSize: '13px',
                            fontWeight: isSelected ? 600 : 500,
                            color: isSelected ? 'var(--primary)' : 'var(--text-secondary)',
                            letterSpacing: '-0.01em'
                          }}
                        >
                          {item.label}
                        </span>}
                      </span>

                      {/* Right side: Badge or Chevron */}
                      {!sidebarCollapsed && <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        {item.badge && (
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              padding: '1px 7px',
                              borderRadius: 999,
                              lineHeight: 1.4,
                              background: item.badgeVariant === 'amber'
                                ? 'var(--accent-orange-light)'
                                : item.badgeVariant === 'emerald'
                                  ? 'var(--accent-emerald-light)'
                                  : item.badgeVariant === 'sky'
                                    ? 'var(--primary-light)'
                                    : 'var(--surface-subtle)',
                              color: item.badgeVariant === 'amber'
                                ? 'var(--accent-orange)'
                                : item.badgeVariant === 'emerald'
                                  ? 'var(--accent-emerald)'
                                  : item.badgeVariant === 'sky'
                                    ? 'var(--primary)'
                                    : 'var(--text-secondary)',
                            }}
                          >
                            {item.badge}
                          </span>
                        )}

                        {isSelected && (
                          <ChevronRight 
                            size={14} 
                            color="var(--primary)" 
                            strokeWidth={2.2}
                          />
                        )}
                      </span>}
                    </button>
                    </Tooltip>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        
        {/* Sidebar Footer Controls */}
        <div style={{
          padding: sidebarCollapsed ? '12px 10px' : '12px 14px',
          borderTop: '1px solid var(--surface-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          background: isDark ? '#07102E' : '#F5F7FC'
        }}>
          <div style={{ display: 'flex', flexDirection: sidebarCollapsed ? 'column' : 'row', gap: 8 }}>
            <Tooltip title={currentLang === 'vi' ? 'Đổi ngôn ngữ' : 'Change language'}>
              <Button
                type="default"
                onClick={() => saveSettings({ language: currentLang === 'vi' ? 'en' : 'vi' })}
                aria-label={currentLang === 'vi' ? 'Đổi ngôn ngữ' : 'Change language'}
                icon={<Globe size={14} color="var(--primary)" />}
                style={{
                  flex: sidebarCollapsed ? undefined : 1,
                  width: sidebarCollapsed ? '100%' : undefined,
                  borderRadius: 8,
                  borderColor: 'var(--surface-border)',
                  background: 'var(--surface-card)',
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  height: 34,
                  fontSize: '12px'
                }}
              >
                {!sidebarCollapsed && (currentLang === 'vi' ? 'Tiếng Việt' : 'English')}
              </Button>
            </Tooltip>

            <Tooltip title={isDark ? (currentLang === 'vi' ? 'Chuyển giao diện Sáng' : 'Switch to Light') : (currentLang === 'vi' ? 'Chuyển giao diện Tối' : 'Switch to Dark')}>
              <Button
                type="default"
                onClick={toggleTheme}
                aria-label={isDark
                  ? (currentLang === 'vi' ? 'Chuyển giao diện Sáng' : 'Switch to Light')
                  : (currentLang === 'vi' ? 'Chuyển giao diện Tối' : 'Switch to Dark')}
                icon={isDark ? <Sun size={15} color="#FBBF24" /> : <Moon size={15} color="var(--text-secondary)" />}
                style={{
                  borderRadius: 8,
                  borderColor: 'var(--surface-border)',
                  background: 'var(--surface-card)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: sidebarCollapsed ? '100%' : 36,
                  height: 34,
                }}
              />
            </Tooltip>
          </div>

          {!sidebarCollapsed && <div style={{
            fontSize: '11px', 
            color: 'var(--text-muted)', 
            textAlign: 'center',
            fontWeight: 500
          }}>
            Alt+B: Song ngữ · Shift: Tra từ
          </div>}
        </div>
      </Sider>

      <Layout style={{ background: 'transparent', position: 'relative', overflow: 'hidden' }}>
        <GeometricBackground isDark={isDark} variant="full" />

        {/* Top Header Bar */}
        <div style={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 32px',
          gap: 16,
          flexWrap: 'wrap',
          borderBottom: '1px solid var(--surface-border)',
          background: isDark ? 'rgba(7, 16, 46, 0.88)' : 'rgba(255, 255, 255, 0.9)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ 
              fontSize: 12, 
              fontWeight: 500, 
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}>
              English Space <span style={{ opacity: 0.4 }}>/</span>
            </span>
            <span style={{ 
              fontSize: 13, 
              fontWeight: 600, 
              color: 'var(--text-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}>
              {allItems.find(m => m.key === location.pathname)?.icon}
              <span>{currentTitle}</span>
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <PomodoroTimerWidget />
            <DeepSeekProxyWidget />
          </div>
        </div>
        <Content style={{ position: 'relative', zIndex: 1, margin: '20px 32px 32px 32px', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
};
