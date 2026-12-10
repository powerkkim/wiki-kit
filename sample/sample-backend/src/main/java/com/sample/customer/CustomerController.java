package com.sample.customer;

@Controller
@RequestMapping(value = "/api/customers")
public class CustomerController {

    @Autowired
    private CustomerService customerService;

    @RequestMapping(value = "/search", method = RequestMethod.POST)
    @ResponseBody
    public List<Customer> search(@RequestBody CustomerCond cond) {
        return customerService.search(cond);
    }

    @DeleteMapping("/{custId}")
    @ResponseBody
    public void remove(@PathVariable String custId) {
        customerService.remove(custId);
    }
}
