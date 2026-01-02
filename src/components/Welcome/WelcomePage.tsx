// WelcomePage.tsx - Softer Design with List-Style Recent Projects

import React, { useState } from 'react';
import {
  FileText,
  FolderOpen,
  Plus,
  Clock,
  Sparkles,
  FileSpreadsheet,
  Presentation,
  ChevronRight,
} from 'lucide-react';
import './WelcomePage.css';

interface RecentProject {
  id: string;
  name: string;
  path: string;
  lastOpened: Date;
  type: 'academic' | 'business' | 'research' | 'personal';
  documentsCount: number;
}

interface WelcomePageProps {
  onCreateProject: () => void;
  onOpenProject: () => void;
  onOpenRecentProject: (projectId: string) => void;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({
  onCreateProject,
  onOpenProject,
  onOpenRecentProject,
}) => {
  const [recentProjects] = useState<RecentProject[]>([
    {
      id: 'proj_1',
      name: 'Program Effectiveness Report 2024',
      path: '/Documents/EZWrite/ProgramReport2024.ezproject',
      lastOpened: new Date(Date.now() - 1000 * 60 * 30),
      type: 'academic',
      documentsCount: 5,
    },
    {
      id: 'proj_2',
      name: 'Q4 Sales Analysis',
      path: '/Documents/EZWrite/Q4Sales.ezproject',
      lastOpened: new Date(Date.now() - 1000 * 60 * 60 * 24),
      type: 'business',
      documentsCount: 3,
    },
    {
      id: 'proj_3',
      name: 'Research Data Collection',
      path: '/Documents/EZWrite/ResearchData.ezproject',
      lastOpened: new Date(Date.now() - 1000 * 60 * 60 * 24 * 3),
      type: 'research',
      documentsCount: 8,
    },
  ]);

  const getProjectTypeIcon = (type: string) => {
    switch (type) {
      case 'academic':
        return '🎓';
      case 'business':
        return '💼';
      case 'research':
        return '🔬';
      default:
        return '📁';
    }
  };

  const getRelativeTime = (date: Date) => {
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
    
    if (seconds < 60) return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)} days ago`;
    
    return date.toLocaleDateString();
  };

  return (
    <div className="welcome-page">
      <div className="welcome-container">
        {/* Header */}
        <div className="welcome-header">
          <div className="welcome-logo">
            <Sparkles size={32} className="logo-icon" />
            <h1>EZWrite</h1>
          </div>
          <p className="welcome-tagline">
            Data-centric workspace for reports, spreadsheets, and presentations
          </p>
        </div>

        {/* Main Actions */}
        <div className="main-actions">
          <button onClick={onCreateProject} className="action-card primary-action">
            <div className="action-icon">
              <Plus size={28} />
            </div>
            <div className="action-content">
              <h3>Create New Project</h3>
              <p>Start with an empty project or choose a template</p>
            </div>
            <ChevronRight size={20} className="action-arrow" />
          </button>

          <button onClick={onOpenProject} className="action-card secondary-action">
            <div className="action-icon">
              <FolderOpen size={28} />
            </div>
            <div className="action-content">
              <h3>Open Existing Project</h3>
              <p>Browse for .ezproject files on your computer</p>
            </div>
            <ChevronRight size={20} className="action-arrow" />
          </button>
        </div>

        {/* Recent Projects - List Style */}
        {recentProjects.length > 0 && (
          <div className="recent-projects-section">
            <div className="section-header">
              <Clock size={18} />
              <h2>Recent Projects</h2>
            </div>

            <div className="recent-projects-list">
              {recentProjects.map((project) => (
                <div
                  key={project.id}
                  className="project-list-item"
                  onClick={() => onOpenRecentProject(project.id)}
                >
                  <span className="project-type-icon">{getProjectTypeIcon(project.type)}</span>
                  
                  <div className="project-info">
                    <div className="project-name">{project.name}</div>
                    <div className="project-meta">
                      {project.documentsCount} document{project.documentsCount !== 1 ? 's' : ''} · {getRelativeTime(project.lastOpened)}
                    </div>
                  </div>

                  <ChevronRight size={18} className="project-arrow" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick Start Guide */}
        <div className="quick-start">
          <h3>✨ What's New in EZWrite</h3>
          <ul>
            <li>
              <strong>Unified Data Store</strong> - One source of truth for all your data
            </li>
            <li>
              <strong>Live Sync</strong> - Charts and tables update automatically
            </li>
            <li>
              <strong>AI Assistant</strong> - Context-aware help for every document type
            </li>
            <li>
              <strong>Smart Actions</strong> - Contextual buttons that adapt to your work
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
};
