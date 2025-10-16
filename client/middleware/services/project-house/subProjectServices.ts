import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import {CreateSubProjectPayload} from "@/middleware/models/project-house/subProjectBifurcation";
import type { CancelablePromise } from "../../core/CancelablePromise";
import { OpenAPI } from "../../core/OpenAPI";
import { request as __request } from "../../core/request";

export class SubProjectServices{

    public static createSubProject(body:CreateSubProjectPayload ): CancelablePromise<any> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/project/subproject/create',
            body: body,
            errors: {
                403: `Sub-project already exists.`,
                500: `Internal server error.`,
            },
        });
    }

    

}