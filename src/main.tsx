import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './components/TopBar/TopBar.css';
   import './components/Editor/EditorComponent.css';
  

// Complete editor and toolbar styles
import './styles/ezwrite-final.css';


// Note: TabBar.css is imported inside TabBar.tsx component

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
