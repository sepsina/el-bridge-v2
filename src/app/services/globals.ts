import { Injectable, Service, signal } from '@angular/core';

import * as gIF from '../gIF';

/*
@Injectable({
    providedIn: 'root'
})
*/
@Service()
export class Globals {

    //setMap = new Map();

    part_num = signal<number | null>(null);
    nwk_params = signal<gIF.nwkParams_t | null>(null);
    node_params = signal<DataView | null>(null);

    constructor(){
        // ---
    };
}
