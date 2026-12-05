import React from 'react';
import { Outlet } from 'react-router-dom';
import { HandDrawnFilter } from '../components/HandDrawn';

export const MarketingLayout: React.FC = () => {
  return (
    <div className="min-h-[100dvh]">
      <HandDrawnFilter />
      <Outlet />
    </div>
  );
};
