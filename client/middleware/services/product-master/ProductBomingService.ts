import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";


export type ProductBombingSku = {
  id: number;
  sku: string;
  unit_of_measure: string;
  quantity: number;
  product_id: number;


  image_url: string;


};


export class ProductBomingService{



    public static getBomingskus(): CancelablePromise<Array<ProductBombingSku>>{
        return __request(OpenAPI,{
            method:"GET",
            url:"/product/bombing/skus",
            errors: {
                500: `Internal server error.`,
                403: `no sku found.`,
            }
        })
    }


    public static postProductionBoming(body:{
        SelectedSkus: string[],
        unit_of_measure: string,
        quantity: number,


        image_url: string
        


    }): CancelablePromise<any>{
        return __request(OpenAPI,{
            method:"POST",
            url:"/product/bombing/create",
            body: body,
            errors: {
                403: `Bombing already exists.`,
                500: `Internal server error.`,
            }
        })
    }

    public static getBomingByProductId(productId: number): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: "GET",
            url: `/product/bombing/get/${productId}`,
            errors: {
                403: `No bombing found for this product.`,
                500: `Internal server error.`,
            },
        });
    }

    public static patchBomingEdit(body: any): CancelablePromise<any> {
        
        return __request(OpenAPI, {
            method: "PATCH",
            url: "/product/bombing/edit",
            body: body,
            errors: {
                403: `No bombing found for this product.`,
                500: `Internal server error.`,
            },
        });
    }

    

}