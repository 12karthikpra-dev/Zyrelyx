import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TopNav } from './components/TopNav';
import { ProjectProvider } from './context/ProjectContext';
import { EditorPage } from './pages/EditorPage';
import { ExportPage } from './pages/ExportPage';
import { LayoutsPage } from './pages/LayoutsPage';
import { ReviewPage } from './pages/ReviewPage';
import { StylesPage } from './pages/StylesPage';
import { UploadPage } from './pages/UploadPage';

export const App: React.FC = () => {
  return (
    <ProjectProvider>
      <BrowserRouter>
        <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
          <TopNav />
          <Routes>
            <Route path="/" element={<Navigate to="/upload" replace />} />
            <Route path="/upload" element={<UploadPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/styles" element={<StylesPage />} />
            <Route path="/layouts" element={<LayoutsPage />} />
            <Route path="/editor" element={<EditorPage />} />
            <Route path="/export" element={<ExportPage />} />
            <Route path="*" element={<Navigate to="/upload" replace />} />
          </Routes>
        </div>
      </BrowserRouter>
    </ProjectProvider>
  );
};

export default App;
