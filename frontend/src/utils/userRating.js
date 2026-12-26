import api from '../utils/api';


export const getTopRatedMovies = async () => {
    const response = await api.get('/api/userRatings');
    console.log("getTopRatedMovies: "+response);
    return response.data.userRatings;
  };