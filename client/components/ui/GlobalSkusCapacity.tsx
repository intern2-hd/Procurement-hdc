// File: hooks/useGlobalCapacity.js or your current file

"use client";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, useMemo } from "react";

// --- Data Fetching Function ---
const fetchGlobalCapacity = async () => {
    // Await the service call. 'dataOrResponse' now holds the result.
    const dataOrResponse = await TicketServices.GlobalTicketSkus(); 

    console.log("Global SKU Capacity Result:", dataOrResponse);

    // CRITICAL: Check if the service returned a standard Response object or the parsed JSON object.
    
    // 1. Check if it's the raw Response object (if it has the .ok method)
    if (dataOrResponse && typeof dataOrResponse.ok === 'boolean') {
        // If it's the raw response, check for success and parse
        if (!dataOrResponse.ok) {
            throw new Error(`Failed to fetch capacity. Status: ${dataOrResponse.status}`);
        }
        const result = await dataOrResponse.json();
        return result.data; // Assuming final API result is { data: [...] }
    } 
    
    // 2. Assume it's the parsed JSON data object itself (the most common pattern for wrappers)
    // The previous service call failed to throw an error on its own, and returned the data.
    // Assuming your data array is either the object itself or nested under a 'data' key:
    if (Array.isArray(dataOrResponse)) {
        return dataOrResponse;
    }
    
    if (dataOrResponse && Array.isArray(dataOrResponse.data)) {
        return dataOrResponse.data;
    }

    // Fallback error if the data format is unexpected
    if (dataOrResponse) {
        throw new Error('Received unexpected data format from SKU service.');
    } else {
        throw new Error('SKU service returned empty response.');
    }
}


export const useGlobalCapacity = () => {
    const queryKey = ["skuGlobalCapacity"]; // 👈 Unique key for the cache

    // 1. Fetch data using useQuery
    const {
        data: rawCapacityData, // The raw array data from the service
        isLoading,
        error,
        refetch, // Built-in refetch function
    } = useQuery({
        queryKey: queryKey,
        queryFn: TicketServices.GlobalTicketSkus, // 👈 Your API fetching function
        staleTime: 1000 * 60 * 5, // Cache for 5 minutes
        // The data is automatically refetched when the window is focused
    });

    // 2. Memoize the array into a Map for O(1) Fast Lookup
    const globalSkuSummaryMap = useMemo(() => {
        const map = new Map();
        if (rawCapacityData && Array.isArray(rawCapacityData)) {
            rawCapacityData.forEach(item => {
                // Key the map by sku_id
                map.set(item.sku_id, item);
            });
        }
        return map;
    }, [rawCapacityData]);

    // 3. Utility function to retrieve data
    const getSkuCapacity = (skuId) => {
        return globalSkuSummaryMap.get(skuId) || null;
    };

   
    return { 
        globalSkuSummaryMap,
        isLoading,
        error: error ? error.message : null, 
        getSkuCapacity, 
        refetch, 
    };
};