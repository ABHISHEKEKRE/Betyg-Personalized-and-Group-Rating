import React, { useEffect } from 'react';
// import { BrowserRouter as Router, Routes, Route, useLocation, useNavigationType } from 'react-router-dom';
import Navbar from './components/navbar';
import Home from './pages/home';
import Search from './pages/search';
import Searchon from './pages/searchon';
import TopRated from './pages/topRated';
import Genres from './pages/genre';
import Login from './pages/login';
import Signup from './pages/signup';
import Logout from './pages/logout';
import Recommendations from './pages/Recommendations';
import Group from './pages/Group';
import GroupManagement from './components/groupManagement';
import MovieDetail from './pages/MovieDetail';
import Footer from './components/footer';
import Onboarding from './pages/Onboarding';
import ImportRatings from './pages/ImportRatings';
import Layout from './components/Layout';
import { BrowserRouter as Router, Routes, Route, useLocation, useNavigationType, Navigate } from 'react-router-dom';

// Every page starts at the top, except when going back
function StartAtTop() {
  const { pathname } = useLocation();
  const how = useNavigationType();
  useEffect(() => { if (how !== 'POP') window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function App() {
  return (
    <>
      <Router>
      <StartAtTop />
      <div className="bg-[#0B192C] text-white text-[17px] leading-normal min-h-screen flex flex-col">
        <Navbar />      
        <main className="grow">
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/search" element={<Search />} />
            <Route path="/search-2" element={<Searchon />} />
            <Route path="/top-rated" element={<TopRated />} />
            <Route path="/recommendations" element={<Recommendations />} />
            <Route path="/import" element={<ImportRatings />} />
            <Route path="/groups" element={<GroupManagement />} />
            <Route path="/groups/:groupId" element={<Group />} />
            <Route path="/movie-detail/:movieId" element={<MovieDetail />} />
            <Route path="/genres" element={<Genres />} />
            <Route path="/login" element={<Login />} />
            <Route path="/logout" element={<Logout />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="*" element={<Navigate to="/" replace />} />
            {/* <Route path="/onboarding" element={<Onboarding />} /> */}
          </Route>
        </Routes>
        </main>
        <Footer />
      </div>
    </Router>
    </>
  );
}

export default App;
