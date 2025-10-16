"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { User } from "@/middleware/models/User";
import { Product, ProductsService, UsersService } from "@/middleware";
import { promise } from "zod";
import { SubProjectServices } from "@/middleware/services/project-house/subProjectServices";
import { set } from "date-fns";
import { Sub } from "@radix-ui/react-dropdown-menu";
import SubProjectDetails from "@/components/project/subProjectDetails";
// 💡 IMPORTANT: Make sure this import is pointing to your corrected component file



const TicketsSkeleton = () => (
    <div className="container mx-auto py-8 px-4">
        <div className="animate-pulse space-y-4">
            <div className="h-10 bg-gray-700 rounded w-full"></div>
            <div className="h-40 bg-gray-700 rounded w-full"></div>
        </div>
    </div>
);


export default function SubProjectDeatailsPage(){

    const params = useParams();

    const rawId = params.parent_id as string;

    const parentId = useMemo(() => {
            if (rawId && !isNaN(parseInt(rawId))) {
                return parseInt(rawId);
            }
            return NaN;
        }, [rawId]); 


        const [allUsers, setAllUsers] = useState<User[]>([]);
        const [allSkus, setAllSkus] = useState<Product[]>([]);
        const [ticketSubTickets, setTicketSubTickets] = useState<any[]>([]); // Adjust type as needed
        const [loading, setLoading] = useState(true);


        useEffect(()=>{
            const loaddata = async()=>{
                if(isNaN(parentId) || parentId <=0){
                    return;
                }

                setLoading(true);

                try{
                    const[usersRes, allSkusRes,ticketDataRes] = await Promise.all([

                        UsersService.getAllUser(),
                        ProductsService.getAllProducts(),
                        TicketServices.getTicketsSubTickets(parentId)

                    ])

                    setAllSkus(allSkusRes);
                    setAllUsers(usersRes);
                    setTicketSubTickets(ticketDataRes);

                    console.log("✅ Sub-Project Details fetched:", ticketDataRes);

                }
                catch(error){

                }
                finally{
                    setLoading(false);

                }
            }
            loaddata();
        },[parentId]);

        if(loading) return <TicketsSkeleton/>;


        return(
            <SubProjectDetails
            
            allUsers={allUsers}
            subTickets={ticketSubTickets}
            allSkus={allSkus}


            />
            
        )

}