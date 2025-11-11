// File: hooks/useGlobalCapacity.js or your current file

"use client";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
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
    // 1. State to store the fetched data (array of capacity objects)
    const [globalCapacityArray, setGlobalCapacityArray] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    // 2. Fetch data on component mount (once)
    useEffect(() => {
        const loadCapacityData = async () => {
            try {
                setIsLoading(true);
                const data = await fetchGlobalCapacity();
                setGlobalCapacityArray(data);
                setError(null);
            } catch (err) {
                console.error("Error loading global capacity:", err);
                setError(err.message || 'An unknown error occurred.');
                setGlobalCapacityArray([]); // Set to empty array on failure
            } finally {
                setIsLoading(false);
            }
        };

        // Note: You might want a dependency array ([]) if you want it to run once
        // or a list of dependencies if the fetch criteria changes.
        loadCapacityData();
    }, []); // Empty dependency array ensures it runs only once on mount

    // 3. Memoize the array into a Map for O(1) Fast Lookup
    const globalSkuSummaryMap = useMemo(() => {
        const map = new Map();
        if (globalCapacityArray && Array.isArray(globalCapacityArray)) {
            globalCapacityArray.forEach(item => {
                // Key the map by sku_id for instant retrieval (as planned)
                map.set(item.sku_id, item);
            });
        }
        return map;
    }, [globalCapacityArray]);

    // 4. Utility function to retrieve data
    const getSkuCapacity = (skuId) => {
        // Return null if the map isn't ready or the SKU isn't found
        return globalSkuSummaryMap.get(skuId) || null;
    };

    // 5. Return the "global" state and utilities
    return { 
        globalSkuSummaryMap,
        isLoading,
        error,
        getSkuCapacity // The global lookup function you requested
    };
};