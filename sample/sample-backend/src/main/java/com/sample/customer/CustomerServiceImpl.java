package com.sample.customer;

@Service
public class CustomerServiceImpl implements CustomerService {

    @Autowired
    private CustomerMapper customerMapper;

    @Override
    public List<Customer> search(CustomerCond cond) {
        return customerMapper.selectCustomers(cond);
    }

    @Override
    public void remove(String custId) {
        customerMapper.deleteCustomer(custId);
        customerMapper.deleteNotExisting(custId);
    }
}
