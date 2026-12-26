// src/components/Layout.jsx
import React from 'react';
import { Helmet } from 'react-helmet';
import { Outlet } from 'react-router-dom';

const Layout = () => {
  return (
    <>
      <Helmet>
      <title>Betyg - Movie Rating Platform</title>
        {/* Google Tag Manager Script. Only on the published site, so local testing isn't counted. */}
        {import.meta.env.PROD && <script async src="https://www.googletagmanager.com/gtag/js?id=G-07DGMP8SQM"></script>}
        {import.meta.env.PROD && <script>
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-07DGMP8SQM');
          `}
        </script>}
      </Helmet>
      <Outlet /> {/* Renders the child route components */}
    </>
  );
};

export default Layout;