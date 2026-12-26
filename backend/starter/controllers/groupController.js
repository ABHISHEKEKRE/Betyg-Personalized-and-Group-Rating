const User = require('./../../models/userModel');
const Group = require('./../../models/userGroupModel');
const jwt = require('jsonwebtoken');
require('dotenv').config();

// Search users by username (partial match)
exports.searchUsers = async (req, res) => {
  const { query } = req.query;
  if (!query) {
    return res.status(400).json({ success: false, message: 'Query parameter is required' });
  }
  try {
    const users = await User.find(
      { username: { $regex: query, $options: 'i' } },
      'username'
    ).limit(10);
    return res.status(200).json({ success: true, data: users });
  } catch (err) {
    console.error('Error searching users:', err);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

// Create or update a group
exports.createOrUpdateGroup = async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'No valid token provided' });
  }
  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWTSECRET);
    const { name, memberIds, groupId } = req.body;

    if (!name || !memberIds || !Array.isArray(memberIds)) {
      return res.status(400).json({ success: false, message: 'Name and memberIds are required' });
    }

    // Verify all memberIds exist
    const users = await User.find({ _id: { $in: memberIds } });
    if (users.length !== memberIds.length) {
      return res.status(400).json({ success: false, message: 'One or more user IDs are invalid' });
    }

    let group;
    if (groupId) {
      // Update existing group
      group = await Group.findById(groupId);
      if (!group) {
        return res.status(404).json({ success: false, message: 'Group not found' });
      }
      if (group.createdBy.toString() !== decoded.id) {
        return res.status(403).json({ success: false, message: 'Unauthorized to update this group' });
      }
      group.name = name;
      group.members = memberIds;
    } else {
      // Create new group
      group = new Group({
        name,
        members: memberIds,
        createdBy: decoded.id,
      });
    }

    await group.save();
    await group.populate('members', 'username'); // the page shows the names
    return res.status(200).json({ success: true, data: group });
  } catch (err) {
    console.error('Error creating/updating group:', err);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

// Fetch groups for the authenticated user
exports.getUserGroups = async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'No valid token provided' });
    }
    const token = authHeader.split(' ')[1];
  
    try {
      const decoded = jwt.verify(token, process.env.JWTSECRET);
      const userId = decoded.id;
  
      const groups = await Group.find({
        $or: [
          { createdBy: userId },
          { members: userId },
        ],
      }).populate('members', 'username').populate('createdBy', 'username');
  
      return res.status(200).json({
        success: true,
        message: 'User groups fetched successfully',
        data: groups,
      });
    } catch (err) {
      console.error('Error fetching user groups:', err);
      return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
  };

// // Get group recommendations (placeholder for your algorithm)
// exports.getGroupRecommendations = async (req, res) => {
//   const { groupId } = req.params;
//   try {
//     const group = await Group.findById(groupId).populate('members', 'ratings');
//     if (!group) {
//       return res.status(404).json({ success: false, message: 'Group not found' });
//     }

//     // Your existing group recommendation algorithm
//     const recommendations = await yourGroupRecommendationAlgorithm(group.members);

//     return res.status(200).json({
//       success: true,
//       message: 'Group recommendations fetched successfully',
//       data: recommendations,
//     });
//   } catch (err) {
//     console.error('Error fetching group recommendations:', err);
//     return res.status(500).json({ success: false, message: 'Internal Server Error' });
//   }
// };

// // Placeholder for your recommendation algorithm
// async function yourGroupRecommendationAlgorithm(members) {
//   // Example: Aggregate ratings and recommend top movies
//   const allRatings = members.flatMap(member => member.ratings);
//   const movieScores = {};

//   allRatings.forEach(rating => {
//     if (!movieScores[rating.movie_id]) {
//       movieScores[rating.movie_id] = { title: rating.movie_title, total: 0, count: 0 };
//     }
//     movieScores[rating.movie_id].total += rating.rating;
//     movieScores[rating.movie_id].count += 1;
//   });

//   const recommendations = Object.entries(movieScores)
//     .map(([movie_id, { title, total, count }]) => ({
//       movie_id,
//       movie_title: title,
//       average_rating: total / count,
//     }))
//     .sort((a, b) => b.average_rating - a.average_rating)
//     .slice(0, 5);

//   return recommendations;
// }