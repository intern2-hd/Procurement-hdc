

// import React, { useState, useEffect } from 'react';
// import { ProductFormDialog } from './product-create-dialog';
// import { ProductBomingService, ProductBombingSku } from '@/middleware/services/product-master/ProductBomingService';

// // Define the types for the data used in the component
// type ProductTag = { id: number; name: string; };
// type ProductFabric = { id: number; code: string; name: string; };
// type MessageState = { type: 'success' | 'error'; text: string; };

// // Placeholder for other data that would be fetched from the backend
// const mockTags: ProductTag[] = [{ id: 1, name: "tag1" }, { id: 2, name: "tag2" }];
// const mockFabrics: ProductFabric[] = [{ id: 1, code: "F01", name: "Fabric 1" }];
// const mockCategories = [{ id: 1, name: "Category 1" }];
// const mockSubCategories = [{ id: 1, name: "Sub-Category 1" }];
// const mockBrands = [{ id: 1, name: "Brand 1" }];
// const mockSizes = [{ id: 1, name: "Size 1" }];
// const mockHsnCodes = [{ id: 1, code: "HSN1", tax: 5 }];
// const mockClassification = [{ id: 1, name: "Class 1" }];
// const mockFields = [
//     { name: "sku", label: "SKU", type: "text", initialValue: "" },
//     { name: "name", label: "Name", type: "text", initialValue: "" },
//     { name: "mrp", label: "MRP", type: "number", initialValue: "" },
//     { name: "cop", label: "COP", type: "number", initialValue: "" },
//     { name: "description", label: "Description", type: "textarea", initialValue: "" },
// ];

// const ProductCreationPage = () => {
//     const [isDialogOpen, setIsDialogOpen] = useState(false);
//     const [isSubmitting, setIsSubmitting] = useState(false);
//     const [formState, setFormState] = useState({});
//     const [imagePreviews, setImagePreviews] = useState([]);

//     // We've added these two state hooks to manage tags and fabrics
//     // as required by the ProductFormDialogProps type.
//     const [tags, setTags] = useState<ProductTag[]>(mockTags);
//     const [fabrics, setFabrics] = useState<ProductFabric[]>(mockFabrics);

//     // State for the product bombing data - Explicitly typed
//     const [bombingSkus, setBombingSkus] = useState<ProductBombingSku[]>([]);
//     const [bombingMessage, setBombingMessage] = useState<MessageState | null>(null);
//     const [isLoadingSkus, setIsLoadingSkus] = useState(false);
//     const [bombingFormState, setBombingFormState] = useState({
//         selectedSkus: [],
//         quantity: "",
//         unitOfMeasure: "",
//     });

//     // Handle fetching SKUs from the backend
//     useEffect(() => {
//         const loadSkus = async () => {
//             setIsLoadingSkus(true);
//             try {
//                 // Call the new service to fetch the data
//                 const fetchedSkus = await ProductBomingService.getBomingskus();
//                 setBombingSkus(fetchedSkus);
//                 setBombingMessage({ type: 'success', text: 'SKU list loaded successfully.' });
//             } catch (error) {
//                 console.error("Failed to fetch SKUs:", error);
//                 setBombingMessage({ type: 'error', text: 'Failed to load SKU list.' });
//             } finally {
//                 setIsLoadingSkus(false);
//             }
//         };
        
//         loadSkus();
//     }, []); // Run only once on mount

//     // Add explicit types to parameters
//     const handleFormChange = (key: string, value: any) => {
//         setFormState(prev => ({ ...prev, [key]: value }));
//     };
    
//     // Add explicit types to parameters
//     const handleBombingFormChange = (key: string, value: any) => {
//         setBombingFormState(prev => ({ ...prev, [key]: value }));
//     };
    
//     // Add explicit types to parameters
//     const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
//         // Image change logic here
//     };

//     const handleSave = () => {
//         setIsSubmitting(true);
//         // This is where you would handle the final submission of the form,
//         // including the new bombingFormState.
//         console.log("Form State:", formState);
//         console.log("Bombing State:", bombingFormState);

//         try {
//             ProductBomingService.postProductionBoming({
//                 SelectedSkus: bombingFormState.selectedSkus,
//                 unit_of_measure: bombingFormState.unitOfMeasure,
//                 quantity: Number(bombingFormState.quantity),
//             }).then(response => {
//                 console.log("Bombing created successfully:", response);
//                 setBombingMessage({ type: 'success', text: 'Bombing created successfully.' });
//             }).catch(error => {
//                 console.error("Failed to create bombing entry:", error);
//                 setBombingMessage({ type: 'error', text: 'Failed to create bombing entry.' });
//             })
//         }
//         catch (error) {
//             console.error("Error during bombing creation:", error);
//             setBombingMessage({ type: 'error', text: 'An error occurred while creating the bombing entry.' });
//         }
        
//         // Simulate API call
//         setTimeout(() => {
//             setIsSubmitting(false);
//             setIsDialogOpen(false);
//             // Use a custom message box instead of alert()
//             console.log("Product created successfully!");
//         }, 2000);
//     };

//     return (
//         <div>
//             {/* Display a message about the SKU fetching process */}
//             {isLoadingSkus && <div style={{ color: 'blue' }}>Loading SKUs...</div>}
//             {bombingMessage && (
//                 <div style={{ color: bombingMessage.type === 'error' ? 'red' : 'green' }}>
//                     {bombingMessage.text}
//                 </div>
//             )}

//             {/* The dialog trigger is now inside this component */}
//             <ProductFormDialog
//                 open={isDialogOpen}
//                 setOpen={setIsDialogOpen}
//                 formState={formState}
//                 handleFormChange={handleFormChange}
//                 handleImageChange={handleImageChange}
//                 handleSave={handleSave}
//                 imagePreviews={imagePreviews}
//                 // Pass the state and the setter functions
//                 tags={tags}
//                 setTags={setTags}
//                 fabrics={fabrics}
//                 setFabrics={setFabrics}
//                 categories={mockCategories}
//                 subCategories={mockSubCategories}
//                 brands={mockBrands}
//                 sizes={mockSizes}
//                 hsnCodes={mockHsnCodes}
//                 classification={mockClassification}
//                 bombingFormState={bombingFormState}
//                 handleBombingFormChange={handleBombingFormChange}
//                 bombingSkus={bombingSkus}
//                 bombingMessage={bombingMessage}
//                 isLoadingSkus={isLoadingSkus}
//                 fields={mockFields}
//                 isSubmitting={isSubmitting}
//             />
//         </div>
//     );
// };

// export default ProductCreationPage;


