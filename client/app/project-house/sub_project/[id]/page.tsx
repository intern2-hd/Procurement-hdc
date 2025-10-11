// "use client";

// import { useEffect, useState } from "react";
// import { useParams } from "next/navigation";
// import { TicketServices } from "@/middleware/services/project-house/ticketServices";
// import { User } from "@/middleware/models/User";
// import { UsersService } from "@/middleware";
// // 💡 IMPORTANT: Make sure this import is pointing to your corrected component file
// import TicketAssignmentTable from "@/components/project/sub-ticket-form"; 

// // Assuming the structure of your main Ticket response
// interface ProjectDetail {
//     ticket_id: string;
//     project_name: string;
//     requester_name: string;
//     owner_name: string;
//     skus: any[]; // Use a more specific SKU type if available
//     // ... other properties
// }

// export default function SubProjectPageClient() {
//   const { id } = useParams();
//   // Ensure projectId is a string if present, null otherwise
//   const projectId = typeof id === 'string' ? id : null; 

//   const [projectData, setProjectData] = useState<ProjectDetail | null>(null);
//   const [loading, setLoading] = useState(true);
//   const [error, setError] = useState<string | null>(null);
//   const [allUsers, setAllUsers] = useState<User[]>([]);

//   // Fetch project details
//   const fetchProjectDetails = async (id: string) => {
//     setLoading(true);
//     try {
//       // 💡 Assuming getTicketById takes a number, so we cast the string id
//       const response = await TicketServices.getTicketById(Number(id));
//       console.log("✅ API Response (Project):", response);
      
//       if (response) {
//         setProjectData(response as ProjectDetail);
//       } else {
//         setError("Project data is missing from the response.");
//       }
//     } catch (err) {
//       console.error("❌ Failed to fetch project details:", err);
//       setError("Failed to fetch project details.");
//     } finally {
//       setLoading(false);
//     }
//   };

//   // Fetch all users
//   const fetchAllUsers = async () => {
//     try {
//       const userRes = await UsersService.getAllUser();
      
//       // 💡 CRITICAL: Ensure 'userRes.data' exists and is an array before setting state
//       const usersArray = Array.isArray(userRes) ? userRes : [];
      
//       console.log("✅ Users fetched in parent:", usersArray);
      
//       // **This log must show an array with user objects for the table to work.**
//       setAllUsers(usersArray);

//     } catch (err) {
//       console.error("❌ Error fetching users:", err);
//       // Keep allUsers as empty array on error
//     }
//   };

//   useEffect(() => {
//     if (projectId) {
//       fetchProjectDetails(projectId);
//     }
//     // Fetch users immediately, regardless of project ID availability
//     fetchAllUsers();
//   }, [projectId]); // Depend on projectId for project details, but users fetch runs once on mount.

//   // --- Render Logic ---

//   if (loading) return <div className="text-center py-10">Loading project data...</div>;
//   if (error) return <div className="text-center text-red-600 py-10">{error}</div>;
//   if (!projectData) return <div className="text-center py-10">No project data available.</div>;

//   const ticketsForTable = [
//     {
//       ticket_id: projectData.ticket_id,
//       project_name: projectData.project_name,
//       requester_name: projectData.requester_name,
//       owner_name: projectData.owner_name,
//       skus: projectData.skus || [],
//     },
//   ];

//   return (
//     <div className="container mx-auto py-8 px-4 bg-gray-900 text-white min-h-screen">
//       <h1 className="text-2xl font-bold mb-6 border-b border-gray-700 pb-3">
//         Project: {projectData.project_name} (ID: {projectId})
//       </h1>

//       {/* The component is named TicketAssignmentTable here to distinguish it, 
//         but in your files, it's SubTicketTable/sub-ticket-form.
//         Ensure you are using the correct, corrected component file here!
//       */}
//       <TicketAssignmentTable
//         projectId={projectId!}
//         allUsers={allUsers} // CRITICAL: This MUST be a populated array
//         tickets={ticketsForTable}
//       />
      
//       {/* DEBUGGING HINT: If the users list is still empty, check the console for 
//         the output of 'Users fetched in parent' and inspect 'userRes.data' 
//         in your network tab.
//       */}
//     </div>
//   );
// }